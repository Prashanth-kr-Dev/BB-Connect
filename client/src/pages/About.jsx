import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync } from '../hooks.js';
import { compact, qty } from '../format.js';
import { Field, StatusBadge } from '../components/ui.jsx';
import { FileIcon, RefreshIcon, TruckIcon, UserIcon } from '../components/Icons.jsx';
import { IF_STATUSES, SO_STATUSES } from '../status.js';

const MODULES = [
  {
    icon: <FileIcon />, title: 'Sales Orders', to: '/sales-orders',
    text: 'Every sales order with status tabs, search, date range and paging. The detail view shows line items with fulfilled and billed progress, item fulfillments, related records (invoices, cash sales, returns…), addresses, totals and the sales rep.',
  },
  {
    icon: <TruckIcon />, title: 'Item Fulfillments', to: '/item-fulfillments',
    text: 'Picks, packs and shipments created from sales orders. The detail view shows a Picked → Packed → Shipped stepper, items by location, packages with tracking numbers, the ship-to address and the warehouse contact.',
  },
  {
    icon: <UserIcon />, title: 'Employees',
    text: 'Sales reps and warehouse staff appear in the right sidebar of each order and fulfillment: title, department, location, contact details, manager and tenure. This directory uses dummy data for now.',
  },
];

const ENDPOINTS = [
  ['GET', '/api/health', 'Data source, account and version'],
  ['GET', '/api/ping', 'Checks the Sales Order RESTlet'],
  ['GET', '/api/ping/fulfillments', 'Checks the Item Fulfillment RESTlet'],
  ['GET', '/api/summary', 'Counts and totals by status'],
  ['GET', '/api/sales-orders', 'q, status, dateFrom, dateTo, page, pageSize'],
  ['GET', '/api/sales-orders/:id', 'Lines, fulfillments, related records'],
  ['GET', '/api/item-fulfillments', 'q, status, createdFrom, dateFrom, dateTo, page, pageSize'],
  ['GET', '/api/item-fulfillments/:id', 'Lines, packages, ship-to'],
  ['GET', '/api/employees', 'q, department, location, salesRep, page, pageSize · demo'],
  ['GET', '/api/employees/:id', 'Full profile, manager, direct reports · demo'],
];

export default function About() {
  const { health, summary } = useOutletContext();
  const live = health?.mode === 'live';
  const source = live ? `NetSuite RESTlet (${health.account})` : 'Demo data';
  const src = (m) => (!health ? null : m === 'live' ? `NetSuite · ${health.account}` : 'Demo data');
  const { data: team } = useAsync(() => api.employees({ pageSize: 100 }), []);
  const departments = team ? [...new Set(team.items.map((e) => e.department))] : [];

  return (
    <div className="page">
      <div className="detail-head">
        <div>
          <div className="eyebrow">About</div>
          <div className="title-row">
            <h1>BB Connect</h1>
            {health?.version && <span className="badge mono">v{health.version}</span>}
          </div>
          <div className="muted about-lead">
            A read-only portal for NetSuite <strong>Sales Orders</strong> and <strong>Item Fulfillments</strong>, so the sales,
            warehouse and finance teams can track orders from approval to shipment and billing without logging in to NetSuite.
          </div>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat">
          <div className="stat-label">Data source</div>
          <div className="stat-value">{!health ? '…' : live ? 'NetSuite' : 'Demo'}</div>
          <div className="stat-sub muted">{live ? health.account : 'no credentials in .env'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Sales Orders</div>
          <div className="stat-value mono">{summary ? qty(summary.salesOrders.total) : '…'}</div>
          <div className="stat-sub muted">{summary ? `${compact(summary.salesOrders.amount)} ${summary.currency || ''}` : ''}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Item Fulfillments</div>
          <div className="stat-value mono">{summary ? qty(summary.fulfillments.total) : '…'}</div>
          <div className="stat-sub muted">{summary ? `${qty(summary.fulfillments.byStatus?.C?.count || 0)} shipped` : ''}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Employees</div>
          <div className="stat-value mono">{team ? qty(team.total) : '…'}</div>
          <div className="stat-sub muted">{departments.length ? `${departments.length} departments · demo` : ''}</div>
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="panel">
            <div className="panel-head"><span className="card-title">What you can do</span></div>
            <div className="module-list">
              {MODULES.map((m) => (
                <div className="module" key={m.title}>
                  <span className="ff-icon">{m.icon}</span>
                  <div>
                    <div className="strong">{m.to ? <Link className="link" to={m.to}>{m.title}</Link> : m.title}</div>
                    <div className="muted small module-text">{m.text}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><span className="card-title">How it works</span></div>
            <ol className="flow">
              <li><span className="flow-step mono">1</span><div><div className="strong">Browser</div><div className="muted small">This web app calls <span className="mono">/api/*</span></div></div></li>
              <li><span className="flow-step mono">2</span><div><div className="strong">BB Connect server</div><div className="muted small">Node / Express. Holds the NetSuite tokens and signs each call.</div></div></li>
              <li><span className="flow-step mono">3</span><div><div className="strong">2 RESTlets</div><div className="muted small">Sales Orders and Item Fulfillments · SuiteScript 2.1 · OAuth 1.0a TBA</div></div></li>
              <li><span className="flow-step mono">4</span><div><div className="strong">NetSuite</div><div className="muted small">Saved searches and record loads, read-only</div></div></li>
            </ol>
          </div>

          <div className="panel">
            <div className="panel-head"><span className="card-title">Status codes</span><span className="muted small">NetSuite letter codes, usable in <span className="mono">status=</span></span></div>
            <div className="legend-grid">
              <div>
                <div className="legend-title muted small">Sales Order</div>
                {SO_STATUSES.map((s) => (
                  <div className="legend-row" key={s.key}><span className="legend-code mono">{s.key}</span><StatusBadge kind="order" code={s.key} label={s.label} /></div>
                ))}
              </div>
              <div>
                <div className="legend-title muted small">Item Fulfillment</div>
                {IF_STATUSES.map((s) => (
                  <div className="legend-row" key={s.key}><span className="legend-code mono">{s.key}</span><StatusBadge kind="fulfillment" code={s.key} label={s.label} /></div>
                ))}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><span className="card-title">API endpoints</span><span className="muted small mono">{ENDPOINTS.length}</span></div>
            <div className="table-wrap">
              <table className="table table-compact">
                <thead><tr><th>Method</th><th>Path</th><th className="hide-sm">Parameters / returns</th></tr></thead>
                <tbody>
                  {ENDPOINTS.map(([m, path, note]) => (
                    <tr key={path}><td className="mono muted">{m}</td><td className="mono strong">{path}</td><td className="muted small hide-sm">{note}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <aside className="detail-side">
          <ConnectionCard health={health} source={source} />

          <div className="panel side-card">
            <div className="card-title">Data sources</div>
            <div className="fields">
              <Field label="Sales Orders">{src(health?.sources?.salesOrders)}</Field>
              <Field label="Related Records">{src(health?.sources?.salesOrders)}</Field>
              <Field label="Item Fulfillments">{src(health?.sources?.fulfillments)}</Field>
              <Field label="Employees">Demo data <span className="demo-pill">Demo</span></Field>
            </div>
            <div className="muted small side-note">Sales Orders and Item Fulfillments each come from their own RESTlet once NetSuite credentials are set. Employees stay on demo data for now.</div>
          </div>

          {departments.length > 0 && (
            <div className="panel side-card">
              <div className="card-title">Team</div>
              <div className="fields">
                {departments.map((d) => (
                  <Field key={d} label={d} mono>{team.items.filter((e) => e.department === d).length}</Field>
                ))}
              </div>
            </div>
          )}

          <div className="panel side-card">
            <div className="card-title">Security</div>
            <ul className="about-list muted small">
              <li>Read-only: the app never creates or changes NetSuite records.</li>
              <li>NetSuite tokens stay on the server and never reach the browser.</li>
              <li>No login of its own: put it behind HTTPS and SSO before sharing.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ConnectionCard({ health, source }) {
  const [check, setCheck] = useState(null);
  const run = async () => {
    setCheck({ loading: true });
    const timed = async (fn) => {
      const t = performance.now();
      try {
        const r = await fn();
        return { ok: true, ms: Math.round(performance.now() - t), ...r };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    };
    const [so, ff] = await Promise.all([timed(api.ping), timed(api.pingFulfillments)]);
    setCheck({ so, ff });
  };
  return (
    <div className="panel side-card">
      <div className="emp-card-head">
        <span className="card-title">Connection</span>
        <button className="btn btn-ghost btn-sm" onClick={run} disabled={check?.loading}>
          <RefreshIcon width={14} height={14} className={check?.loading ? 'spin' : ''} /> Test
        </button>
      </div>
      <div className="fields">
        <Field label="Source">{health ? source : null}</Field>
        <Field label="Account" mono>{health?.account}</Field>
        <Field label="Sales Orders" mono><span className="id-small">{health?.restlets?.salesOrders?.scriptId}</span></Field>
        <Field label="Fulfillments" mono><span className="id-small">{health?.restlets?.fulfillments?.scriptId}</span></Field>
        <Field label="Auth">OAuth 1.0a TBA</Field>
        {check && !check.loading && (
          <>
            <Field label="SO ping" mono>{check.so.ok ? `OK · ${check.so.ms} ms` : check.so.message}</Field>
            <Field label="IF ping" mono>{check.ff.ok ? `OK · ${check.ff.ms} ms` : check.ff.message}</Field>
            {check.so.ok && <Field label="User">{check.so.user}</Field>}
            {check.so.ok && <Field label="Role" mono>{check.so.role}</Field>}
          </>
        )}
      </div>
    </div>
  );
}
