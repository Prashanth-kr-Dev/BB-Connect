import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 4995;
const base = `http://127.0.0.1:${PORT}`;
let app;
const basic = (u, p) => ({ Authorization: 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') });

before(async () => {
  app = spawn(process.execPath, ['src/index.js'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PORT: String(PORT), APP_USERNAME: 'tester', APP_PASSWORD: 'secret-pass', SALES_ORDERS_MODE: 'mock', FULFILLMENTS_MODE: 'mock' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(base + '/api/health'); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
});
after(() => app?.kill());

test('login: no credentials → 401 with sign-in prompt', async () => {
  const r = await fetch(base + '/api/health');
  assert.equal(r.status, 401);
  assert.match(r.headers.get('www-authenticate'), /Basic/);
});

test('login: wrong password → 401', async () => {
  assert.equal((await fetch(base + '/api/sales-orders', { headers: basic('tester', 'nope') })).status, 401);
  assert.equal((await fetch(base + '/api/sales-orders', { headers: basic('other', 'secret-pass') })).status, 401);
});

test('login: right credentials → data', async () => {
  const r = await fetch(base + '/api/sales-orders', { headers: basic('tester', 'secret-pass') });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).success, true);
});

test('login: /healthz answers without login and shows no data', async () => {
  const r = await fetch(base + '/healthz');
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'ok');
});
