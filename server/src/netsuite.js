import crypto from 'node:crypto';
import { config } from './config.js';

/** RFC 3986 percent-encoding, as OAuth 1.0a requires. */
const enc = (s) =>
  encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export class NetSuiteError extends Error {
  constructor(message, { code = 'NETSUITE_ERROR', status = 502 } = {}) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Builds the OAuth 1.0a (TBA) Authorization header for a RESTlet call.
 * NetSuite requires HMAC-SHA256 and the account ID as realm.
 */
export function buildAuthHeader(method, baseUrl, query) {
  const { consumerKey, consumerSecret, tokenId, tokenSecret, realm } = config.ns;
  const oauth = {
    oauth_consumer_key: consumerKey,
    oauth_token: tokenId,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_signature_method: 'HMAC-SHA256',
    oauth_version: '1.0',
  };

  // Signature base string: every query param + oauth param, encoded and sorted.
  const params = Object.entries({ ...query, ...oauth })
    .map(([k, v]) => [enc(k), enc(v)])
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const baseString = [method.toUpperCase(), enc(baseUrl), enc(params)].join('&');
  const signingKey = `${enc(consumerSecret)}&${enc(tokenSecret)}`;
  const signature = crypto.createHmac('sha256', signingKey).update(baseString).digest('base64');

  const header = Object.entries({ ...oauth, oauth_signature: signature })
    .map(([k, v]) => `${k}="${enc(v)}"`)
    .join(', ');
  return `OAuth realm="${realm}", ${header}`;
}

/**
 * Calls a RESTlet with GET ?action=... and returns its `data`.
 * `target` picks the deployment: the main BB Connect RESTlet by default,
 * or config.ns.salesOrders for the separate Sales Order RESTlet.
 */
export async function callRestlet(action, params = {}, target = config.ns) {
  const { restletBase, scriptId, deployId } = target;
  const { timeoutMs } = config.ns;
  if (!restletBase) throw new NetSuiteError('NetSuite RESTlet URL is not configured.', { code: 'CONFIG', status: 500 });

  const url = new URL(restletBase);
  const query = Object.fromEntries(url.searchParams.entries());
  if (!query.script) query.script = scriptId;
  if (!query.deploy) query.deploy = deployId;
  query.action = action;
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') query[k] = String(v);
  }

  const baseUrl = `${url.origin}${url.pathname}`;
  const qs = Object.entries(query).map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');

  let res;
  try {
    res = await fetch(`${baseUrl}?${qs}`, {
      method: 'GET',
      headers: {
        Authorization: buildAuthHeader('GET', baseUrl, query),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timedOut = e.name === 'TimeoutError' || e.name === 'AbortError';
    throw new NetSuiteError(timedOut ? 'NetSuite did not respond in time.' : `Could not reach NetSuite: ${e.message}`, {
      code: timedOut ? 'TIMEOUT' : 'NETWORK',
      status: 504,
    });
  }

  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
    if (typeof body === 'string') body = JSON.parse(body); // some deployments double-encode
  } catch {
    throw new NetSuiteError(`Unexpected response from NetSuite (HTTP ${res.status}).`, { status: 502 });
  }

  if (!res.ok) {
    const err = body?.error || {};
    throw new NetSuiteError(err.message || `NetSuite returned HTTP ${res.status}.`, {
      code: err.code || `HTTP_${res.status}`,
      status: 502,
    });
  }
  if (body?.success === false) {
    const err = body.error || {};
    throw new NetSuiteError(err.message || 'NetSuite reported an error.', {
      code: err.code || 'NETSUITE_ERROR',
      status: err.code === 'NOT_FOUND' || err.code === 'INVALID_ID' ? 404 : 502,
    });
  }
  return body?.data ?? body;
}

/** Calls the separate Sales Order RESTlet (netsuite/bb_sales_order_restlet.js). */
export const callSalesOrderRestlet = (action, params = {}) => callRestlet(action, params, config.ns.salesOrders);

/** Calls the separate Item Fulfillment RESTlet (netsuite/bb_item_fulfillment_restlet.js). */
export const callFulfillmentRestlet = (action, params = {}) => callRestlet(action, params, config.ns.fulfillments);
