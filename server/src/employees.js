/**
 * Employee directory — DUMMY DATA for now.
 *
 * These endpoints never call NetSuite, even when it is connected. To switch to
 * live employees later, add `listEmployees` / `getEmployee` actions to the
 * RESTlet and call them from here with callRestlet, keeping the same shapes.
 *
 * Sales rep names match the `salesRep` values on demo sales orders, and the
 * Operations staff match the demo warehouse locations, so the detail pages can
 * link orders and fulfillments to a person.
 */

const SUBSIDIARY = 'BB Trading UAE';

const RAW = [
  // id, first, last, title, department, location, supervisorId, hireDate, phone ext, isSalesRep
  [301, 'Khalid', 'Rahman', 'General Manager', 'Management', 'Dubai Main Warehouse', null, '2015-03-01', 100, false],
  [302, 'Sara', 'Al Marzouqi', 'Sales Manager', 'Sales', 'Dubai Main Warehouse', 301, '2017-06-11', 110, true],
  [303, 'Omar', 'Haddad', 'Senior Account Manager', 'Sales', 'Dubai Main Warehouse', 302, '2018-09-02', 111, true],
  [304, 'Priya', 'Nair', 'Account Manager', 'Sales', 'Abu Dhabi Store', 302, '2020-01-15', 112, true],
  [305, 'Daniel', 'Brooks', 'Account Manager — Key Accounts', 'Sales', 'Jebel Ali DC', 302, '2019-04-22', 113, true],
  [306, 'Layla', 'Mansour', 'Inside Sales Executive', 'Sales', 'Dubai Main Warehouse', 302, '2022-08-08', 114, true],
  [307, 'Rajesh', 'Menon', 'Operations Manager', 'Operations', 'Jebel Ali DC', 301, '2016-11-20', 120, false],
  [308, 'Fatima', 'Zahra', 'Warehouse Supervisor', 'Operations', 'Dubai Main Warehouse', 307, '2019-02-03', 121, false],
  [309, 'Joseph', 'Mathew', 'Warehouse Supervisor', 'Operations', 'Jebel Ali DC', 307, '2018-05-14', 122, false],
  [310, 'Hamza', 'Siddiqui', 'Store Supervisor', 'Operations', 'Abu Dhabi Store', 307, '2021-03-29', 123, false],
  [311, 'Arjun', 'Pillai', 'Logistics Coordinator', 'Operations', 'Jebel Ali DC', 307, '2023-01-09', 124, false],
  [312, 'Mariam', 'Yousef', 'Finance Manager', 'Finance', 'Dubai Main Warehouse', 301, '2017-10-01', 130, false],
  [313, 'Thomas', 'Varghese', 'Accounts Receivable Officer', 'Finance', 'Dubai Main Warehouse', 312, '2021-07-18', 131, false],
  [314, 'Noura', 'Al Hashimi', 'Customer Service Lead', 'Customer Service', 'Dubai Main Warehouse', 302, '2020-12-06', 140, false],
];

const TODAY = new Date(Date.UTC(2026, 11, 12));
const tenure = (iso) => {
  const months = Math.max(0, Math.floor((TODAY - new Date(iso + 'T00:00:00Z')) / (30.44 * 86400000)));
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} yr${y === 1 ? '' : 's'}`, m && `${m} mo`].filter(Boolean).join(' ') || 'New';
};
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');

const employees = RAW.map(([id, first, last, title, department, location, supervisorId, hireDate, ext, isSalesRep], i) => ({
  id: String(id),
  entityId: `EMP-${String(id - 300).padStart(4, '0')}`,
  name: `${first} ${last}`,
  firstName: first,
  lastName: last,
  initials: `${first[0]}${last.replace(/^Al /, '')[0]}`,
  title,
  department,
  subsidiary: SUBSIDIARY,
  location,
  email: `${slug(first)}.${slug(last)}@bbtrading.example`,
  phone: `+971 4 555 0${ext}`,
  mobile: `+971 50 ${String(id * 7919).slice(-3)} ${String(id * 104729 + i).slice(-4)}`,
  supervisorId: supervisorId ? String(supervisorId) : null,
  supervisor: null,
  hireDate,
  tenure: tenure(hireDate),
  status: 'Active',
  isSalesRep,
  workHours: department === 'Operations' ? 'Sat–Thu · 07:00–16:00' : 'Mon–Fri · 08:30–17:30',
}));
const byId = new Map(employees.map((e) => [e.id, e]));
employees.forEach((e) => (e.supervisor = e.supervisorId ? byId.get(e.supervisorId).name : null));

const LIST_FIELDS = ['id', 'entityId', 'name', 'initials', 'title', 'department', 'location', 'email', 'phone', 'isSalesRep', 'status'];
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

const clampInt = (v, def, min, max) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? def : Math.min(max, Math.max(min, n));
};

export function listEmployees(params = {}) {
  const q = String(params.q || '').trim().toLowerCase();
  const dept = String(params.department || '').trim().toLowerCase();
  const loc = String(params.location || '').trim().toLowerCase();
  const rows = employees.filter((e) => {
    if (q && ![e.name, e.entityId, e.title, e.email, e.department].some((f) => f.toLowerCase().includes(q))) return false;
    if (dept && e.department.toLowerCase() !== dept) return false;
    if (loc && e.location.toLowerCase() !== loc) return false;
    if (params.salesRep === 'true' && !e.isSalesRep) return false;
    return true;
  });
  const pageSize = clampInt(params.pageSize, 50, 1, 100);
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(clampInt(params.page, 1, 1, 100000), totalPages);
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize).map((e) => pick(e, LIST_FIELDS)),
    page,
    pageSize,
    total,
    totalPages,
    source: 'demo',
  };
}

export function getEmployee(id) {
  const e = byId.get(String(id));
  if (!e) return null;
  return {
    ...e,
    directReports: employees.filter((r) => r.supervisorId === e.id).map((r) => pick(r, ['id', 'name', 'title'])),
    source: 'demo',
  };
}

export const employeeSource = 'demo';
