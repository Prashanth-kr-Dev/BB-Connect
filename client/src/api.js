const qs = (params = {}) => {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') s.set(k, v);
  });
  const str = s.toString();
  return str ? `?${str}` : '';
};

async function request(path) {
  let res;
  try {
    res = await fetch(`/api${path}`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new Error('Cannot reach the BB Connect server.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const err = new Error(body?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = body?.error?.code;
    throw err;
  }
  return body.data;
}

export const api = {
  health: () => request('/health'),
  summary: () => request('/summary'),
  salesOrders: (params) => request(`/sales-orders${qs(params)}`),
  salesOrder: (id) => request(`/sales-orders/${encodeURIComponent(id)}`),
  fulfillments: (params) => request(`/item-fulfillments${qs(params)}`),
  fulfillment: (id) => request(`/item-fulfillments/${encodeURIComponent(id)}`),
  ping: () => request('/ping'),
  pingFulfillments: () => request('/ping/fulfillments'),
  employees: (params) => request(`/employees${qs(params)}`),
  employee: (id) => request(`/employees/${encodeURIComponent(id)}`),
};
