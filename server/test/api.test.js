// End-to-end API tests. Runs against mock data by default;
// with DATA_MODE=live they hit your NetSuite account (read-only).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 4999;
const BASE = `http://localhost:${PORT}/api`;
let server;

const get = async (path) => {
  const res = await fetch(BASE + path);
  return { status: res.status, body: await res.json() };
};

before(async () => {
  server = spawn(process.execPath, [resolve(here, '../src/index.js')], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test', APP_USERNAME: '', APP_PASSWORD: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server did not start');
});
after(() => server?.kill());

let firstOrder;
let firstFulfillment;

test('health reports a data source', async () => {
  const { status, body } = await get('/health');
  assert.equal(status, 200);
  assert.ok(['mock', 'live'].includes(body.data.mode));
  console.log(`   data source: ${body.data.mode} (${body.data.account})`);
});

test('ping reaches the RESTlet', async () => {
  const { body } = await get('/ping');
  assert.equal(body.success, true);
  assert.equal(body.data.ok, true);
});

test('summary has sales order and fulfillment counts', async () => {
  const { body } = await get('/summary');
  assert.ok(body.data.salesOrders.total >= 0);
  assert.ok(body.data.fulfillments.total >= 0);
});

test('sales order list is paged', async () => {
  const { body } = await get('/sales-orders?pageSize=5');
  const d = body.data;
  assert.ok(Array.isArray(d.items));
  assert.ok(d.items.length <= 5);
  assert.equal(d.pageSize, 5);
  assert.ok(d.totalPages >= 1);
  if (d.items.length) {
    for (const k of ['id', 'tranId', 'date', 'customer', 'status', 'statusCode', 'total']) assert.ok(k in d.items[0], `missing ${k}`);
  }
  firstOrder = d.items.find(Boolean);
});

test('sales order status filter only returns that status', async () => {
  const { body } = await get('/sales-orders?status=G&pageSize=20');
  body.data.items.forEach((o) => assert.equal(o.statusCode, 'G'));
});

test('sales order search narrows results', async () => {
  if (!firstOrder) return;
  const { body } = await get(`/sales-orders?q=${encodeURIComponent(firstOrder.tranId)}`);
  assert.ok(body.data.items.some((o) => o.id === firstOrder.id));
});

test('sales order view has lines, related records and fulfillments', async () => {
  // pick an order that has fulfillments if possible
  const { body: list } = await get('/sales-orders?status=D,E,F,G&pageSize=5');
  const target = list.data.items[0] || firstOrder;
  if (!target) return;
  const { status, body } = await get(`/sales-orders/${target.id}`);
  assert.equal(status, 200);
  const so = body.data;
  assert.equal(so.tranId, target.tranId);
  assert.ok(Array.isArray(so.lines) && so.lines.length > 0);
  assert.ok(Array.isArray(so.related));
  assert.ok(Array.isArray(so.fulfillments));
  so.fulfillments.forEach((f) => assert.ok(so.related.some((r) => r.id === f.id && r.type === 'ItemShip')));
  console.log(`   ${so.tranId}: ${so.lines.length} lines, ${so.fulfillments.length} fulfillments, ${so.related.length} related`);
});

test('fulfillment list is paged and filterable', async () => {
  const { body } = await get('/item-fulfillments?status=C&pageSize=5');
  body.data.items.forEach((f) => assert.equal(f.statusCode, 'C'));
  const { body: all } = await get('/item-fulfillments?pageSize=5');
  firstFulfillment = all.data.items[0];
});

test('fulfillment view links back to its sales order', async () => {
  if (!firstFulfillment) return;
  const { body } = await get(`/item-fulfillments/${firstFulfillment.id}`);
  const f = body.data;
  assert.equal(f.tranId, firstFulfillment.tranId);
  assert.ok(Array.isArray(f.lines) && f.lines.length > 0);
  assert.ok(Array.isArray(f.packages));
  if (f.createdFromId) {
    const { status } = await get(`/sales-orders/${f.createdFromId}`);
    assert.equal(status, 200);
  }
});

test('bad ids are rejected', async () => {
  const { status, body } = await get('/sales-orders/abc');
  assert.equal(status, 400);
  assert.equal(body.success, false);
});

test('missing records return 404', async () => {
  const { status } = await get('/item-fulfillments/999999999');
  assert.equal(status, 404);
});

test('employees list is dummy data and searchable', async () => {
  const { status, body } = await get('/employees');
  assert.equal(status, 200);
  assert.equal(body.data.source, 'demo');
  assert.ok(body.data.items.length > 0);
  const { body: hit } = await get('/employees?q=Priya%20Nair');
  assert.equal(hit.data.items.length, 1);
  assert.equal(hit.data.items[0].name, 'Priya Nair');
  const { body: ops } = await get('/employees?department=Operations');
  assert.ok(ops.data.items.every((e) => e.department === 'Operations'));
});

test('employee view has supervisor and direct reports', async () => {
  const { body } = await get('/employees/302');
  assert.equal(body.data.name, 'Sara Al Marzouqi');
  assert.equal(body.data.supervisor, 'Khalid Rahman');
  assert.ok(body.data.directReports.length >= 4);
  assert.equal((await get('/employees/999')).status, 404);
  assert.equal((await get('/employees/abc')).status, 400);
});

test('every demo sales rep has an employee record', async (t) => {
  if ((await get('/health')).body.data.sources?.salesOrders === 'live') return t.skip('live NetSuite reps are not in the demo employee list');
  const { body } = await get('/sales-orders?pageSize=100');
  const order = (await get(`/sales-orders/${body.data.items[0].id}`)).body.data;
  const { body: emp } = await get(`/employees?q=${encodeURIComponent(order.salesRep)}`);
  assert.equal(emp.data.items[0]?.name, order.salesRep);
});
