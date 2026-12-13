import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import dotenv from 'dotenv';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = resolve(here, '..', '..');

dotenv.config({ path: resolve(ROOT_DIR, '.env') });
dotenv.config({ path: resolve(ROOT_DIR, 'server', '.env') });

// `npm start` passes --production instead of NODE_ENV=production so it also works on Windows.
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';

/** Reads an env var; empty values fall back to the default. */
const env = (k, d = '') => String(process.env[k] ?? '').trim() || d;

const ns = {
  accountId: env('NS_ACCOUNT_ID'),
  consumerKey: env('NS_CONSUMER_KEY'),
  consumerSecret: env('NS_CONSUMER_SECRET'),
  tokenId: env('NS_TOKEN_ID'),
  tokenSecret: env('NS_TOKEN_SECRET'),
  scriptId: env('NS_RESTLET_SCRIPT_ID', 'customscript_bb_connect_restlet'),
  deployId: env('NS_RESTLET_DEPLOY_ID', 'customdeploy_bb_connect_restlet'),
  restletUrl: env('NS_RESTLET_URL'),
  timeoutMs: Number(env('NS_TIMEOUT_MS', '30000')) || 30000,
};

const hasCredentials = Boolean(
  ns.accountId && ns.consumerKey && ns.consumerSecret && ns.tokenId && ns.tokenSecret
);

/** live | mock. Empty means `fallback`. Live without credentials falls back to mock. */
function pickMode(name, fallback) {
  const v = env(name).toLowerCase();
  let m = v === 'live' || v === 'mock' ? v : fallback;
  if (m === 'live' && !hasCredentials) {
    console.warn(`[bb-connect] ${name}=live but NetSuite credentials are incomplete — using demo data.`);
    m = 'mock';
  }
  return m;
}

// Sales Orders (list + view) use their own RESTlet and go live as soon as credentials are set.
const soMode = pickMode('SALES_ORDERS_MODE', hasCredentials ? 'live' : 'mock');
// Item Fulfillments (list + view) use their own RESTlet too. DATA_MODE is the old name of this setting.
const ifDefault = env('DATA_MODE').toLowerCase() || (hasCredentials ? 'live' : 'mock');
const mode = env('FULFILLMENTS_MODE') ? pickMode('FULFILLMENTS_MODE', 'mock') : pickMode('DATA_MODE', ifDefault);

/** Host fragment NetSuite uses in URLs: 1234567_SB1 -> 1234567-sb1 */
const host = ns.accountId.toLowerCase().replace(/_/g, '-');
const defaultRestletBase = host ? `https://${host}.restlets.api.netsuite.com/app/site/hosting/restlet.nl` : '';

/** A deployment's External URL already names its script and deploy; prefer those over the ID settings. */
function restletTarget(urlKey, scriptKey, scriptDefault, deployKey, deployDefault) {
  const url = env(urlKey);
  let fromUrl = {};
  try { fromUrl = url ? Object.fromEntries(new URL(url).searchParams) : {}; } catch { /* invalid URL: ignore */ }
  return {
    scriptId: fromUrl.script || env(scriptKey, scriptDefault),
    deployId: fromUrl.deploy || env(deployKey, deployDefault),
    restletBase: url || defaultRestletBase,
  };
}

export const config = {
  port: Number(env('PORT', '4000')) || 4000,
  production: process.env.NODE_ENV === 'production',
  mode,
  soMode,
  ns: {
    ...ns,
    realm: ns.accountId.toUpperCase().replace(/-/g, '_'),
    restletBase: ns.restletUrl || defaultRestletBase,
    appBase: host ? `https://${host}.app.netsuite.com` : null,
    /** The separate Sales Order RESTlet (netsuite/bb_sales_order_restlet.js). */
    salesOrders: restletTarget('NS_SO_RESTLET_URL', 'NS_SO_RESTLET_SCRIPT_ID', 'customscript_bb_so_restlet', 'NS_SO_RESTLET_DEPLOY_ID', 'customdeploy_bb_so_restlet'),
    /** The separate Item Fulfillment RESTlet (netsuite/bb_item_fulfillment_restlet.js). */
    fulfillments: restletTarget('NS_IF_RESTLET_URL', 'NS_IF_RESTLET_SCRIPT_ID', 'customscript_bb_if_restlet', 'NS_IF_RESTLET_DEPLOY_ID', 'customdeploy_bb_if_restlet'),
  },
};
