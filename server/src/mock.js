/**
 * Demo data with exactly the same shapes the RESTlet returns.
 * Used when NetSuite credentials are missing, or with SALES_ORDERS_MODE=mock / FULFILLMENTS_MODE=mock.
 */
import { NetSuiteError } from './netsuite.js';

const SO_STATUS = {
  A: 'Pending Approval',
  B: 'Pending Fulfillment',
  C: 'Cancelled',
  D: 'Partially Fulfilled',
  E: 'Pending Billing/Partially Fulfilled',
  F: 'Pending Billing',
  G: 'Billed',
  H: 'Closed',
};
const IF_STATUS = { A: 'Picked', B: 'Packed', C: 'Shipped' };

const CUSTOMERS = [
  { id: 101, name: 'Al Noor Trading LLC', city: 'Dubai' },
  { id: 102, name: 'Gulf Horizon Contracting', city: 'Abu Dhabi' },
  { id: 103, name: 'Desert Peak Engineering', city: 'Sharjah' },
  { id: 104, name: 'Marina Facilities Management', city: 'Dubai' },
  { id: 105, name: 'Falcon Industrial Supplies', city: 'Ajman' },
  { id: 106, name: 'Blue Creek Hospitality', city: 'Dubai' },
  { id: 107, name: 'Oasis Medical Equipment', city: 'Al Ain' },
  { id: 108, name: 'Saffron Retail Group', city: 'Dubai' },
  { id: 109, name: 'Coastal Marine Services', city: 'Ras Al Khaimah' },
  { id: 110, name: 'Northgate Logistics FZE', city: 'Jebel Ali' },
  { id: 111, name: 'Crescent Builders', city: 'Abu Dhabi' },
  { id: 112, name: 'Silverline Electricals', city: 'Sharjah' },
];

const ITEMS = [
  { id: 501, name: 'BB-1001', desc: 'Deep groove ball bearing 40 mm', rate: 18.5 },
  { id: 502, name: 'BB-1002', desc: 'Tapered roller bearing 55 mm', rate: 42.0 },
  { id: 503, name: 'BB-2010', desc: 'Stainless hex bolt M12 (box of 50)', rate: 65.0 },
  { id: 504, name: 'BB-2044', desc: 'Hydraulic hose 1/2" x 10 m', rate: 128.0 },
  { id: 505, name: 'BB-3100', desc: 'Industrial V-belt B-62', rate: 34.75 },
  { id: 506, name: 'BB-3205', desc: 'Pillow block unit UCP208', rate: 89.0 },
  { id: 507, name: 'BB-4001', desc: 'LED high-bay light 150W', rate: 245.0 },
  { id: 508, name: 'BB-4120', desc: 'Copper cable 4 mm² (100 m roll)', rate: 310.0 },
  { id: 509, name: 'BB-5003', desc: 'Safety gloves cut-resistant (pair)', rate: 12.0 },
  { id: 510, name: 'BB-5017', desc: 'Hard hat ANSI Type I, white', rate: 28.0 },
  { id: 511, name: 'BB-6200', desc: 'Pneumatic fitting kit 8 mm', rate: 54.5 },
  { id: 512, name: 'BB-7001', desc: 'Gear oil ISO VG 220 (20 L)', rate: 198.0 },
  { id: 513, name: 'BB-7105', desc: 'Lithium grease cartridge 400 g', rate: 16.25 },
  { id: 514, name: 'BB-8300', desc: 'Digital multimeter CAT III', rate: 375.0 },
];

const REPS = ['Omar Haddad', 'Priya Nair', 'Daniel Brooks', 'Layla Mansour'];
const LOCATIONS = ['Dubai Main Warehouse', 'Jebel Ali DC', 'Abu Dhabi Store'];
const TERMS = ['Net 30', 'Net 45', 'Net 60', 'Due on Receipt'];
const SHIP_METHODS = ['DHL Express', 'Aramex Domestic', 'FedEx International Priority', 'Own Fleet', 'Customer Pickup'];
const MEMOS = ['', '', 'Deliver to site gate 3', 'Urgent — plant shutdown', 'Call before delivery', 'Quarterly replenishment', ''];

// --- deterministic random
let seed = 20261213;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (a) => a[Math.floor(rnd() * a.length)];
const weighted = (pairs) => {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let x = rnd() * total;
  for (const [v, w] of pairs) if ((x -= w) < 0) return v;
  return pairs[0][0];
};
const round2 = (n) => Math.round(n * 100) / 100;
const TODAY = new Date(Date.UTC(2026, 11, 12));
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (isoDate) => Math.round((TODAY - new Date(isoDate + 'T00:00:00Z')) / 86400000);
const address = (c) => `${c.name}\nWarehouse ${int(1, 40)}, Industrial Area ${int(1, 18)}\n${c.city}\nUnited Arab Emirates`;

const salesOrders = [];
const fulfillments = [];

(function build() {
  const N = 72;
  let ifSeq = 8120;
  let invSeq = 22340;

  for (let i = 0; i < N; i++) {
    const age = Math.round((N - 1 - i) * 1.6);
    const date = addDays(TODAY, -age);
    const statusCode =
      age <= 4 ? weighted([['A', 3], ['B', 6], ['D', 2]])
      : age <= 20 ? weighted([['B', 4], ['D', 4], ['E', 3], ['F', 5], ['G', 4], ['C', 1]])
      : weighted([['F', 2], ['G', 14], ['H', 4], ['C', 1], ['E', 1]]);

    const customer = pick(CUSTOMERS);
    const lineCount = int(1, 5);
    const used = new Set();
    const lines = [];
    while (lines.length < lineCount) {
      const it = pick(ITEMS);
      if (used.has(it.id)) continue;
      used.add(it.id);
      const qty = int(1, 40);
      lines.push({
        line: lines.length + 1,
        item: it.name,
        itemId: String(it.id),
        itemType: 'InvtPart',
        description: it.desc,
        quantity: qty,
        quantityFulfilled: 0,
        quantityBilled: 0,
        rate: it.rate,
        amount: round2(qty * it.rate),
        location: pick(LOCATIONS),
        units: 'Each',
      });
    }

    const full = ['F', 'G', 'H'].includes(statusCode);
    const partial = ['D', 'E'].includes(statusCode);
    if (full) lines.forEach((l) => (l.quantityFulfilled = l.quantity));
    if (partial) {
      lines.forEach((l, idx) => {
        l.quantityFulfilled = idx === 0 ? Math.max(1, Math.floor(l.quantity * 0.5)) : rnd() < 0.5 ? l.quantity : 0;
      });
      if (lines.every((l) => l.quantityFulfilled === l.quantity)) lines[0].quantityFulfilled = Math.max(0, lines[0].quantity - 1) || 0;
    }

    const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
    const discount = rnd() < 0.25 ? -round2(subtotal * 0.05) : 0;
    const shipping = pick([0, 0, 45, 75, 120]);
    const tax = round2((subtotal + discount + shipping) * 0.05);
    const total = round2(subtotal + discount + shipping + tax);

    const so = {
      id: String(4100 + i),
      tranId: `SO-${10450 + i}`,
      date: iso(date),
      status: SO_STATUS[statusCode],
      statusCode,
      customer: customer.name,
      customerId: String(customer.id),
      currency: 'AED',
      memo: pick(MEMOS) || null,
      poNumber: `PO-${int(70000, 99999)}`,
      shipDate: iso(addDays(date, int(2, 10))),
      salesRep: pick(REPS),
      location: pick(LOCATIONS),
      terms: pick(TERMS),
      shipMethod: pick(SHIP_METHODS),
      billAddress: address(customer),
      shipAddress: address(customer),
      subtotal,
      discount,
      tax,
      shipping,
      total,
      lines,
      related: [],
      fulfillments: [],
    };

    // ---- item fulfillments
    const toShip = lines.filter((l) => l.quantityFulfilled > 0);
    if (toShip.length) {
      const groups = full && toShip.length > 1 && rnd() < 0.4
        ? [toShip.slice(0, Math.ceil(toShip.length / 2)), toShip.slice(Math.ceil(toShip.length / 2))]
        : [toShip];
      groups.forEach((group, gi) => {
        const ifDate = addDays(date, Math.min(age, int(1, 3) + gi * 2));
        const ifAge = daysAgo(iso(ifDate));
        const code = ifAge <= 2 ? pick(['A', 'B']) : partial && gi === groups.length - 1 && rnd() < 0.3 ? 'B' : 'C';
        const ship = so.shipMethod;
        const shipped = code === 'C' && !ship.includes('Pickup') && !ship.includes('Own Fleet');
        const packages = shipped
          ? Array.from({ length: int(1, 2) }, () => ({
              weight: round2(int(20, 400) / 10),
              tracking: String(int(100000, 999999)) + String(int(1000, 9999)),
              description: pick(['Carton', 'Pallet', 'Crate']),
            }))
          : [];
        const ful = {
          id: String(9000 + ifSeq - 8120),
          tranId: `IF-${ifSeq++}`,
          date: iso(ifDate),
          status: IF_STATUS[code],
          statusCode: code,
          customer: so.customer,
          customerId: so.customerId,
          createdFrom: `Sales Order #${so.tranId}`,
          createdFromId: so.id,
          shipMethod: ship,
          trackingNumbers: packages.map((p) => p.tracking).join(' ') || null,
          shipAddress: so.shipAddress,
          memo: null,
          lines: group.map((l, idx) => ({
            line: idx + 1,
            item: l.item,
            itemId: l.itemId,
            description: l.description,
            quantity: l.quantityFulfilled,
            location: l.location,
            units: l.units,
          })),
          packages,
        };
        fulfillments.push(ful);
        so.fulfillments.push({
          id: ful.id,
          tranId: ful.tranId,
          date: ful.date,
          status: ful.status,
          statusCode: ful.statusCode,
          shipMethod: ful.shipMethod,
          trackingNumbers: ful.trackingNumbers,
          lines: ful.lines.map(({ item, itemId, description, quantity, location }) => ({ item, itemId, description, quantity, location })),
        });
        so.related.push({
          id: ful.id, type: 'ItemShip', typeLabel: 'Item Fulfillment', tranId: ful.tranId,
          date: ful.date, status: ful.status, statusCode: ful.statusCode, amount: 0,
        });
      });
    }

    // ---- invoices
    if (['E', 'G', 'H'].includes(statusCode)) {
      lines.forEach((l) => (l.quantityBilled = l.quantityFulfilled));
      const billed = statusCode === 'E'
        ? round2(lines.reduce((s, l) => s + l.quantityBilled * l.rate, 0) * 1.05)
        : total;
      const paid = statusCode !== 'E' && age > 35 ? true : rnd() < 0.3;
      so.related.push({
        id: String(15000 + invSeq - 22340),
        type: 'CustInvc',
        typeLabel: 'Invoice',
        tranId: `INV-${invSeq++}`,
        date: iso(addDays(date, Math.min(age, int(3, 6)))),
        status: paid ? 'Paid In Full' : 'Open',
        statusCode: paid ? 'paidInFull' : 'open',
        amount: billed,
      });
    }
    so.related.sort((a, b) => a.date.localeCompare(b.date));
    salesOrders.push(so);
  }
  salesOrders.reverse(); // newest first
  fulfillments.sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));
})();

// --- query helpers mirroring the RESTlet
const clampInt = (v, def, min, max) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? def : Math.min(max, Math.max(min, n));
};

function page(rows, params) {
  const pageSize = clampInt(params.pageSize, 20, 5, 100);
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(clampInt(params.page, 1, 1, 100000), totalPages);
  return { items: rows.slice((p - 1) * pageSize, p * pageSize), page: p, pageSize, total, totalPages };
}

function filter(rows, params, fields) {
  const q = String(params.q || '').trim().toLowerCase();
  const codes = String(params.status || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  return rows.filter((r) => {
    if (q && !fields.some((f) => String(r[f] || '').toLowerCase().includes(q))) return false;
    if (codes.length && !codes.includes(r.statusCode)) return false;
    if (params.dateFrom && r.date < params.dateFrom) return false;
    if (params.dateTo && r.date > params.dateTo) return false;
    if (params.createdFrom && r.createdFromId !== String(params.createdFrom)) return false;
    return true;
  });
}

const notFound = (what) => new NetSuiteError(`${what} not found.`, { code: 'NOT_FOUND', status: 404 });
const pickFields = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

const actions = {
  ping: () => ({ ok: true, account: 'DEMO', user: 'Demo User', role: 3, time: new Date().toISOString() }),

  summary: () => {
    const group = (rows, labels, amountKey) => {
      const out = { total: 0, amount: 0, byStatus: {} };
      rows.forEach((r) => {
        const s = (out.byStatus[r.statusCode] ||= { label: labels[r.statusCode], count: 0, amount: 0 });
        s.count++;
        s.amount = round2(s.amount + (amountKey ? r[amountKey] : 0));
        out.total++;
        out.amount = round2(out.amount + (amountKey ? r[amountKey] : 0));
      });
      return out;
    };
    return {
      salesOrders: group(salesOrders, SO_STATUS, 'total'),
      fulfillments: group(fulfillments, IF_STATUS, null),
      currency: 'AED',
    };
  },

  listSalesOrders: (p) =>
    page(
      filter(salesOrders, p, ['tranId', 'customer', 'poNumber']).map((so) =>
        pickFields(so, ['id', 'tranId', 'date', 'customer', 'customerId', 'status', 'statusCode', 'total', 'currency', 'memo', 'poNumber', 'shipDate'])
      ),
      p
    ),

  getSalesOrder: (p) => {
    const so = salesOrders.find((s) => s.id === String(p.id));
    if (!so) throw notFound('Sales order');
    return so;
  },

  listFulfillments: (p) =>
    page(
      filter(fulfillments, p, ['tranId', 'customer', 'createdFrom']).map((f) =>
        pickFields(f, ['id', 'tranId', 'date', 'customer', 'customerId', 'createdFrom', 'createdFromId', 'status', 'statusCode', 'shipMethod', 'trackingNumbers'])
      ),
      p
    ),

  getFulfillment: (p) => {
    const f = fulfillments.find((x) => x.id === String(p.id));
    if (!f) throw notFound('Item fulfillment');
    return f;
  },
};

export async function callMock(action, params = {}) {
  const fn = actions[action];
  if (!fn) throw new NetSuiteError(`Unknown action "${action}".`, { code: 'UNKNOWN_ACTION', status: 400 });
  await new Promise((r) => setTimeout(r, 120 + Math.random() * 180)); // feel like a network call
  return structuredClone(fn(params));
}
