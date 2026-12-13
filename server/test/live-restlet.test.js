// Tests the LIVE Sales Order and Item Fulfillment paths without a real NetSuite account.
// A fake NetSuite RESTlet endpoint checks every request the way NetSuite does
// (OAuth 1.0a TBA, HMAC-SHA256, realm, script/deploy ids) and returns canned data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const NS_PORT = 4998;
const APP_PORT = 4997;
const BASE = `http://localhost:${APP_PORT}/api`;
const CREDS = {
  NS_ACCOUNT_ID: '1234567_SB1',
  NS_CONSUMER_KEY: 'ck-test',
  NS_CONSUMER_SECRET: 'cs-test',
  NS_TOKEN_ID: 'tk-test',
  NS_TOKEN_SECRET: 'ts-test',
};

const calls = [];
const rejected = [];
let nsServer;
let app;

// ---------- independent OAuth 1.0a check (RFC 5849), as NetSuite does it
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
function verify(req, url) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('OAuth ')) return 'missing OAuth header';
  const o = Object.fromEntries([...h.slice(6).matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], decodeURIComponent(m[2])]));
  if (o.realm !== '1234567_SB1') return `bad realm ${o.realm}`;
  if (o.oauth_signature_method !== 'HMAC-SHA256') return 'not HMAC-SHA256';
  if (o.oauth_consumer_key !== CREDS.NS_CONSUMER_KEY || o.oauth_token !== CREDS.NS_TOKEN_ID) return 'wrong key/token';
  if (Math.abs(Date.now() / 1000 - Number(o.oauth_timestamp)) > 300) return 'stale timestamp';
  const params = [...url.searchParams.entries()];
  for (const [k, v] of Object.entries(o)) if (k !== 'realm' && k !== 'oauth_signature') params.push([k, v]);
  const norm = params.map(([k, v]) => [enc(k), enc(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
  const baseString = ['GET', enc(`http://127.0.0.1:${NS_PORT}${url.pathname}`), enc(norm.map(([k, v]) => `${k}=${v}`).join('&'))].join('&');
  const expected = crypto.createHmac('sha256', `${enc(CREDS.NS_CONSUMER_SECRET)}&${enc(CREDS.NS_TOKEN_SECRET)}`).update(baseString).digest('base64');
  return expected === o.oauth_signature ? null : 'signature mismatch';
}

// ---------- canned RESTlet responses (same shapes as bb_sales_order_restlet.js)
const ORDER = {
  id: '777', tranId: 'SO-LIVE-1', date: '2026-12-10', status: 'Pending Fulfillment', statusCode: 'B',
  customer: 'Live Customer LLC', customerId: '55', currency: 'AED', memo: null, poNumber: 'PO-1',
  shipDate: '2026-12-15', salesRep: 'Priya Nair', location: 'Dubai Main Warehouse', terms: 'Net 30',
  shipMethod: 'DHL Express', billAddress: 'Live Customer LLC\nDubai', shipAddress: 'Live Customer LLC\nDubai',
  subtotal: 100, discount: 0, tax: 5, shipping: 0, total: 105,
  lines: [{ line: 1, item: 'BB-1', itemId: '1', itemType: 'InvtPart', description: 'Bearing', quantity: 2, quantityFulfilled: 0, quantityBilled: 0, rate: 50, amount: 100, location: 'Dubai Main Warehouse', units: 'Each' }],
  related: [], fulfillments: [],
};
const FULFILLMENT = {
  id: '888', tranId: 'IF-LIVE-1', date: '2026-12-11', status: 'Shipped', statusCode: 'C', customer: 'Live Customer LLC', customerId: '55',
  createdFrom: 'Sales Order #SO-LIVE-1', createdFromId: '777', shipMethod: 'DHL Express', trackingNumbers: '1Z999', shipAddress: 'Live Customer LLC\nDubai',
  memo: null, lines: [{ line: 1, item: 'BB-1', itemId: '1', description: 'Bearing', quantity: 2, location: 'Jebel Ali DC', units: 'Each' }],
  packages: [{ weight: 3.5, tracking: '1Z999', description: 'Carton' }],
};
function respondIF(params) {
  switch (params.action) {
    case 'ping': return { success: true, data: { ok: true, account: '1234567_SB1', user: 'Integration User', role: 1001, script: 'customscript_bb_if_restlet' } };
    case 'summary': return { success: true, data: { fulfillments: { total: 1, amount: 0, byStatus: { C: { label: 'Shipped', count: 1, amount: 0 } } } } };
    case 'listFulfillments': {
      const { lines, packages, shipAddress, memo, ...head } = FULFILLMENT;
      const items = params.createdFrom && params.createdFrom !== '777' ? [] : [head];
      return { success: true, data: { items, page: 1, pageSize: Number(params.pageSize || 20), total: items.length, totalPages: 1 } };
    }
    case 'getFulfillment':
      return params.id === '888' ? { success: true, data: FULFILLMENT } : { success: false, error: { code: 'NOT_FOUND', message: 'That record does not exist.' } };
    default:
      return { success: false, error: { code: 'UNKNOWN_ACTION', message: `Unknown action "${params.action}".` } };
  }
}
function respond(params) {
  switch (params.action) {
    case 'ping': return { success: true, data: { ok: true, account: '1234567_SB1', user: 'Integration User', role: 1001, time: new Date().toISOString() } };
    case 'summary': return { success: true, data: { salesOrders: { total: 1, amount: 105, byStatus: { B: { label: 'Pending Fulfillment', count: 1, amount: 105 } } }, currency: null } };
    case 'listSalesOrders': {
      const { lines, related, fulfillments, ...head } = ORDER;
      const items = params.q && !'so-live-1 live customer'.includes(params.q.toLowerCase()) ? [] : [head];
      return { success: true, data: { items, page: Number(params.page || 1), pageSize: Number(params.pageSize || 20), total: items.length, totalPages: 1 } };
    }
    case 'getSalesOrder':
      if (params.id === '777') return { success: true, data: ORDER };
      if (params.id === '500') return { success: false, error: { code: 'INSUFFICIENT_PERMISSION', message: 'Permission Violation' } };
      return { success: false, error: { code: 'NOT_FOUND', message: 'That record does not exist.' } };
    default:
      return { success: false, error: { code: 'UNKNOWN_ACTION', message: `Unknown action "${params.action}".` } };
  }
}

before(async () => {
  nsServer = createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${NS_PORT}`);
    const params = Object.fromEntries(url.searchParams);
    calls.push(params);
    const problem = verify(req, url);
    res.setHeader('Content-Type', 'application/json');
    if (problem) {
      rejected.push(problem);
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: { code: 'INVALID_LOGIN_ATTEMPT', message: `Invalid login attempt (${problem}).` } }));
    }
    if (params.script === 'customscript_bb_so_restlet' && params.deploy === 'customdeploy_bb_so_restlet') return res.end(JSON.stringify(respond(params)));
    if (params.script === 'customscript_bb_if_restlet' && params.deploy === 'customdeploy_bb_if_restlet') return res.end(JSON.stringify(respondIF(params)));
    res.statusCode = 400;
    res.end(JSON.stringify({ error: { code: 'SSS_INVALID_SCRIPTLET_ID', message: 'Wrong script/deploy.' } }));
  });
  await new Promise((r) => nsServer.listen(NS_PORT, '127.0.0.1', r));

  app = spawn(process.execPath, [resolve(here, '../src/index.js')], {
    env: {
      ...process.env,
      ...CREDS,
      PORT: String(APP_PORT),
      NODE_ENV: 'test',
      APP_USERNAME: '',
      APP_PASSWORD: '',
      SALES_ORDERS_MODE: '',
      FULFILLMENTS_MODE: '',
      DATA_MODE: '',
      NS_SO_RESTLET_URL: `http://127.0.0.1:${NS_PORT}/app/site/hosting/restlet.nl`,
      NS_IF_RESTLET_URL: `http://127.0.0.1:${NS_PORT}/app/site/hosting/restlet.nl`,
      NS_IF_RESTLET_SCRIPT_ID: '',
      NS_IF_RESTLET_DEPLOY_ID: '',
      NS_SO_RESTLET_SCRIPT_ID: '',
      NS_SO_RESTLET_DEPLOY_ID: '',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('App did not start');
});
after(() => { app?.kill(); nsServer?.close(); });

const get = async (path) => {
  const res = await fetch(BASE + path);
  return { status: res.status, body: await res.json() };
};

test('live: sales orders and fulfillments are live, employees stay demo', async () => {
  const { body } = await get('/health');
  assert.deepEqual(body.data.sources, { salesOrders: 'live', fulfillments: 'live', employees: 'demo' });
  assert.equal(body.data.restlets.fulfillments.scriptId, 'customscript_bb_if_restlet');
  assert.equal(body.data.account, '1234567_SB1');
  assert.equal(body.data.appBase, 'https://1234567-sb1.app.netsuite.com');
});

test('live: ping goes to the Sales Order RESTlet', async () => {
  const { body } = await get('/ping');
  assert.equal(body.data.user, 'Integration User');
});

test('live: sales order list comes from NetSuite with filters passed through', async () => {
  const { body } = await get('/sales-orders?status=B,D&q=live&page=1&pageSize=10&dateFrom=2026-12-01');
  assert.equal(body.data.items[0].tranId, 'SO-LIVE-1');
  const call = calls.findLast((c) => c.action === 'listSalesOrders');
  assert.equal(call.status, 'B,D');
  assert.equal(call.q, 'live');
  assert.equal(call.pageSize, '10');
  assert.equal(call.dateFrom, '2026-12-01');
});

test('live: sales order view comes from NetSuite', async () => {
  const { body } = await get('/sales-orders/777');
  assert.equal(body.data.customer, 'Live Customer LLC');
  assert.equal(body.data.lines.length, 1);
});

test('live: NetSuite errors map to clear API errors', async () => {
  const missing = await get('/sales-orders/12345');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');
  const denied = await get('/sales-orders/500');
  assert.equal(denied.status, 502);
  assert.equal(denied.body.error.code, 'INSUFFICIENT_PERMISSION');
  assert.equal((await get('/sales-orders/abc')).status, 400); // never reaches NetSuite
});

test('live: summary combines both RESTlets', async () => {
  const { body } = await get('/summary');
  assert.equal(body.data.salesOrders.total, 1);
  assert.equal(body.data.fulfillments.total, 1);
  const summaries = calls.filter((c) => c.action === 'summary').map((c) => c.script);
  assert.ok(summaries.includes('customscript_bb_so_restlet') && summaries.includes('customscript_bb_if_restlet'));
});

test('live: fulfillment ping goes to the Item Fulfillment RESTlet', async () => {
  const { body } = await get('/ping/fulfillments');
  assert.equal(body.data.script, 'customscript_bb_if_restlet');
});

test('live: fulfillment list comes from the Item Fulfillment RESTlet with filters', async () => {
  const { body } = await get('/item-fulfillments?status=C&q=live&createdFrom=777&pageSize=5&dateTo=2026-12-31');
  assert.equal(body.data.items[0].tranId, 'IF-LIVE-1');
  const call = calls.findLast((c) => c.action === 'listFulfillments');
  assert.equal(call.script, 'customscript_bb_if_restlet');
  assert.equal(call.status, 'C');
  assert.equal(call.createdFrom, '777');
  assert.equal(call.dateTo, '2026-12-31');
});

test('live: fulfillment view comes from the Item Fulfillment RESTlet', async () => {
  const { body } = await get('/item-fulfillments/888');
  assert.equal(body.data.createdFromId, '777');
  assert.equal(body.data.packages[0].tracking, '1Z999');
  assert.equal((await get('/item-fulfillments/999')).status, 404);
});

test('live: sales order actions never go to the fulfillment RESTlet (and back)', () => {
  const so = ['listSalesOrders', 'getSalesOrder'];
  const ff = ['listFulfillments', 'getFulfillment'];
  assert.ok(calls.filter((c) => so.includes(c.action)).every((c) => c.script === 'customscript_bb_so_restlet'));
  assert.ok(calls.filter((c) => ff.includes(c.action)).every((c) => c.script === 'customscript_bb_if_restlet'));
});

test('live: every request carried a valid NetSuite signature', () => {
  assert.ok(calls.length >= 6);
  assert.deepEqual(rejected, []);
  assert.ok(calls.every((c) => c.deploy === c.script.replace('customscript_', 'customdeploy_')));
});
