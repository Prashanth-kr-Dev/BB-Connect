// Quick live check of both RESTlets: npm --prefix server run ping
import { config } from './src/config.js';
import { callFulfillmentRestlet, callSalesOrderRestlet } from './src/netsuite.js';

if (config.soMode !== 'live' && config.mode !== 'live') {
  console.log('Both sections are on demo data — fill in the NetSuite credentials in .env.');
  process.exit(1);
}
let failed = false;
const step = async (title, fn) => {
  try { console.log(`✔ ${title}: ${await fn()}`); } catch (e) { failed = true; console.error(`✘ ${title}: ${e.code || ''} ${e.message}`); }
};

if (config.soMode === 'live') {
  const { scriptId, deployId } = config.ns.salesOrders;
  console.log(`\nSales Order RESTlet (${scriptId} / ${deployId})`);
  await step('ping', async () => { const w = await callSalesOrderRestlet('ping'); return `${w.account} as ${w.user} (role ${w.role})`; });
  await step('list', async () => {
    const l = await callSalesOrderRestlet('listSalesOrders', { pageSize: 5 });
    if (l.items[0]) {
      const so = await callSalesOrderRestlet('getSalesOrder', { id: l.items[0].id });
      return `${l.total} orders · latest ${so.tranId}: ${so.customer}, ${so.status}, ${so.lines.length} lines, ${so.fulfillments.length} fulfillments`;
    }
    return `${l.total} orders`;
  });
}
if (config.mode === 'live') {
  const { scriptId, deployId } = config.ns.fulfillments;
  console.log(`\nItem Fulfillment RESTlet (${scriptId} / ${deployId})`);
  await step('ping', async () => { const w = await callFulfillmentRestlet('ping'); return `${w.account} as ${w.user} (role ${w.role})`; });
  await step('list', async () => {
    const l = await callFulfillmentRestlet('listFulfillments', { pageSize: 5 });
    if (l.items[0]) {
      const f = await callFulfillmentRestlet('getFulfillment', { id: l.items[0].id });
      return `${l.total} fulfillments · latest ${f.tranId}: ${f.status}, ${f.lines.length} lines, ${f.packages.length} packages, from ${f.createdFrom}`;
    }
    return `${l.total} fulfillments`;
  });
}
process.exit(failed ? 1 : 0);
