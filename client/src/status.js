/** Sales order statuses (NetSuite letter codes) and their monochrome tone. */
export const SO_STATUSES = [
  { key: 'A', label: 'Pending Approval', tone: 'pending' },
  { key: 'B', label: 'Pending Fulfillment', tone: 'pending' },
  { key: 'D', label: 'Partially Fulfilled', tone: 'progress' },
  { key: 'E', label: 'Pending Billing/Partially Fulfilled', tone: 'progress' },
  { key: 'F', label: 'Pending Billing', tone: 'progress' },
  { key: 'G', label: 'Billed', tone: 'done' },
  { key: 'H', label: 'Closed', tone: 'muted' },
  { key: 'C', label: 'Cancelled', tone: 'void' },
];

/** Tabs on the list page — some group several codes. */
export const SO_TABS = [
  { key: '', label: 'All' },
  { key: 'A', label: 'Pending Approval' },
  { key: 'B', label: 'Pending Fulfillment' },
  { key: 'D,E', label: 'Partially Fulfilled' },
  { key: 'F', label: 'Pending Billing' },
  { key: 'G', label: 'Billed' },
  { key: 'H', label: 'Closed' },
  { key: 'C', label: 'Cancelled' },
];

export const IF_STATUSES = [
  { key: 'A', label: 'Picked', tone: 'pending' },
  { key: 'B', label: 'Packed', tone: 'progress' },
  { key: 'C', label: 'Shipped', tone: 'done' },
];

export const IF_TABS = [{ key: '', label: 'All' }, ...IF_STATUSES.map(({ key, label }) => ({ key, label }))];

const OTHER_TONES = { paidInFull: 'done', open: 'pending' };

export function toneFor(kind, code) {
  const list = kind === 'fulfillment' ? IF_STATUSES : kind === 'order' ? SO_STATUSES : [];
  return list.find((s) => s.key === code)?.tone || OTHER_TONES[code] || 'pending';
}
