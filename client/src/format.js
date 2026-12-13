const numberFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const intFmt = new Intl.NumberFormat('en-US');

export const money = (value, currency) => {
  const n = Number(value) || 0;
  return currency ? `${numberFmt.format(n)} ${currency}` : numberFmt.format(n);
};
export const amount = (value) => numberFmt.format(Number(value) || 0);
export const qty = (value) => intFmt.format(Number(value) || 0);
export const compact = (value) =>
  new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(Number(value) || 0);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const date = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
};

/** "Sales Order #SO-10450" -> "SO-10450" */
export const docNumber = (text) => (text ? String(text).replace(/^.*#/, '') : '—');

/** NetSuite text fields can hold HTML line breaks ("<br>"); turn them into real line breaks. */
export const plainText = (text) => (text == null ? text : String(text).replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/g, ' ').trim());

export const pct = (part, whole) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0);
