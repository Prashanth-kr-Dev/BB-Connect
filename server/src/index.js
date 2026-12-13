import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config, ROOT_DIR } from './config.js';
import { callFulfillmentRestlet, callSalesOrderRestlet } from './netsuite.js';
import { callMock } from './mock.js';
import { employeeSource, getEmployee, listEmployees } from './employees.js';

// Each section has its own RESTlet: Sales Orders → bb_sales_order_restlet, Item Fulfillments → bb_item_fulfillment_restlet.
const callSO = config.soMode === 'live' ? callSalesOrderRestlet : callMock;
const callIF = config.mode === 'live' ? callFulfillmentRestlet : callMock;
const anyLive = config.soMode === 'live' || config.mode === 'live';
const app = express();
app.disable('x-powered-by');

// Liveness check for the hosting platform: no data, no login.
app.get('/healthz', (req, res) => res.type('text').send('ok'));

// Optional login (HTTP Basic). On when APP_USERNAME and APP_PASSWORD are set — required before sharing a public link.
const login = { user: process.env.APP_USERNAME || '', pass: process.env.APP_PASSWORD || '' };
const sha = (v) => createHash('sha256').update(String(v)).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));
if (login.user && login.pass) {
  app.use((req, res, next) => {
    const [scheme, token] = String(req.headers.authorization || '').split(' ');
    if (scheme === 'Basic' && token) {
      const text = Buffer.from(token, 'base64').toString('utf8');
      const i = text.indexOf(':');
      if (i > 0 && same(text.slice(0, i), login.user) & same(text.slice(i + 1), login.pass)) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="BB Connect", charset="UTF-8"');
    res.status(401).send('Sign in to BB Connect.');
  });
}

const api = express.Router();

/** Wraps a handler so it returns { success, data } and forwards errors. */
const handle = (fn) => async (req, res, next) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (e) {
    next(e);
  }
};

const listParams = (q) => {
  const out = {};
  for (const k of ['q', 'status', 'page', 'pageSize', 'dateFrom', 'dateTo', 'createdFrom']) {
    if (typeof q[k] === 'string' && q[k] !== '') out[k] = q[k].slice(0, 120);
  }
  return out;
};

const idParam = (req) => {
  if (!/^\d{1,12}$/.test(req.params.id)) {
    const e = new Error('Invalid record id.');
    e.status = 400;
    e.code = 'INVALID_ID';
    throw e;
  }
  return req.params.id;
};

/**
 * Some accounts return grouped status values as "SalesOrd:B" / "ItemShip:C" instead of "B" / "C".
 * Strip the record-type prefix and merge, so the app always sees plain letter codes.
 */
function normalizeStatuses(group) {
  if (!group?.byStatus) return group;
  const byStatus = {};
  for (const [key, s] of Object.entries(group.byStatus)) {
    const code = key.replace(/^[A-Za-z]+:/, '');
    const cur = byStatus[code];
    byStatus[code] = cur ? { ...cur, count: cur.count + s.count, amount: cur.amount + s.amount } : s;
  }
  return { ...group, byStatus };
}

api.get('/health', handle(async () => ({
  mode: config.soMode,
  account: anyLive ? config.ns.accountId : 'DEMO',
  appBase: anyLive ? config.ns.appBase : null,
  sources: { salesOrders: config.soMode, fulfillments: config.mode, employees: employeeSource },
  employees: employeeSource,
  restlet: { scriptId: config.ns.salesOrders.scriptId, deployId: config.ns.salesOrders.deployId },
  restlets: {
    salesOrders: { scriptId: config.ns.salesOrders.scriptId, deployId: config.ns.salesOrders.deployId },
    fulfillments: { scriptId: config.ns.fulfillments.scriptId, deployId: config.ns.fulfillments.deployId },
  },
  version: '1.3.0',
})));
api.get('/ping', handle(() => callSO('ping')));
api.get('/ping/fulfillments', handle(() => callIF('ping')));
api.get('/summary', handle(async () => {
  // Sales order counts from the Sales Order RESTlet, fulfillment counts from the Item Fulfillment RESTlet.
  const [so, rest] = await Promise.all([callSO('summary'), callIF('summary')]);
  return {
    salesOrders: normalizeStatuses(so.salesOrders),
    fulfillments: normalizeStatuses(rest.fulfillments),
    currency: config.soMode === 'live' ? so.currency : rest.currency,
  };
}));
api.get('/sales-orders', handle((req) => callSO('listSalesOrders', listParams(req.query))));
api.get('/sales-orders/:id', handle((req) => callSO('getSalesOrder', { id: idParam(req) })));
api.get('/item-fulfillments', handle((req) => callIF('listFulfillments', listParams(req.query))));
api.get('/item-fulfillments/:id', handle((req) => callIF('getFulfillment', { id: idParam(req) })));

// Employees: dummy data for now (see employees.js), never NetSuite.
api.get('/employees', handle((req) => {
  const p = {};
  for (const k of ['q', 'department', 'location', 'salesRep', 'page', 'pageSize']) {
    if (typeof req.query[k] === 'string' && req.query[k] !== '') p[k] = req.query[k].slice(0, 120);
  }
  return listEmployees(p);
}));
api.get('/employees/:id', handle((req) => {
  const e = getEmployee(idParam(req));
  if (!e) throw Object.assign(new Error('Employee not found.'), { status: 404, code: 'NOT_FOUND' });
  return e;
}));

api.use((req, res) => res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Unknown endpoint.' } }));

// eslint-disable-next-line no-unused-vars
api.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(`[bb-connect] ${req.method} ${req.originalUrl} →`, err.code || '', err.message);
  res.status(status).json({ success: false, error: { code: err.code || 'ERROR', message: err.message || 'Unexpected error.' } });
});

app.use('/api', api);

// Serve the built web app in production.
// Locally: client/dist. On Vercel: from src/spa-html.js and src/spa-assets.js
// (written by scripts/vercel-build.mjs), so everything stays behind the login.
const dist = resolve(ROOT_DIR, 'client', 'dist');
const spaHtml = existsSync(dist) ? null : (await import('./spa-html.js').catch(() => null))?.default;
if (existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => res.sendFile(resolve(dist, 'index.html')));
} else if (spaHtml) {
  const assets = (await import('./spa-assets.js').catch(() => null))?.default || {};
  app.get('/assets/:name', (req, res, next) => {
    const a = Object.hasOwn(assets, req.params.name) && assets[req.params.name];
    if (!a) return next();
    res.type(a.type).set('Cache-Control', 'public, max-age=31536000, immutable').send(Buffer.from(a.base64, 'base64'));
  });
  app.get('*', (req, res) => res.type('html').set('Cache-Control', 'no-store').send(spaHtml));
}

export default app;

if (!process.env.VERCEL) app.listen(config.port, () => {
  console.log(`\n  BB Connect API  →  http://localhost:${config.port}/api`);
  const label = (m) => (m === 'live' ? `NetSuite ${config.ns.accountId}` : 'demo data');
  console.log(`  Sales Orders    →  ${label(config.soMode)}${config.soMode === 'live' ? ` (${config.ns.salesOrders.scriptId})` : ''}`);
  console.log(`  Fulfillments    →  ${label(config.mode)}${config.mode === 'live' ? ` (${config.ns.fulfillments.scriptId})` : ''}`);
  console.log(`  Employees       →  demo data\n`);
});
