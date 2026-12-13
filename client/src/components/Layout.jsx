import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { compact, qty } from '../format.js';
import { MoonIcon, SunIcon } from './Icons.jsx';

function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0B0E11' : '#FFFFFF');
    try { localStorage.setItem('bb-theme', theme); } catch { /* ignore */ }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function Ticker({ summary }) {
  if (!summary) {
    return (
      <div className="ticker">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="tick" key={i}><span className="skeleton" style={{ width: 70, height: 10 }} /><span className="skeleton" style={{ width: 48, height: 16 }} /></div>
        ))}
      </div>
    );
  }
  const so = summary.salesOrders?.byStatus || {};
  const ff = summary.fulfillments?.byStatus || {};
  const c = (o, ...keys) => keys.reduce((s, k) => s + (o[k]?.count || 0), 0);
  const total = summary.salesOrders?.total || 0;
  const open = c(so, 'A', 'B', 'D', 'E', 'F');
  const items = [
    { label: 'Sales Orders', value: qty(total), sub: 'all time' },
    { label: 'Open', value: qty(open), sub: total ? `${Math.round((open / total) * 100)}% of orders` : '—' },
    { label: 'Pending Fulfillment', value: qty(c(so, 'B')), sub: 'awaiting pick' },
    { label: 'Partially Fulfilled', value: qty(c(so, 'D', 'E')), sub: 'in progress' },
    { label: 'Pending Billing', value: qty(c(so, 'F')), sub: 'ready to invoice' },
    { label: 'Order Value', value: compact(summary.salesOrders?.amount), sub: summary.currency || 'base currency' },
    { label: 'Fulfillments', value: qty(summary.fulfillments?.total || 0), sub: `${qty(c(ff, 'C'))} shipped` },
    { label: 'Picked / Packed', value: `${qty(c(ff, 'A'))} / ${qty(c(ff, 'B'))}`, sub: 'not yet shipped' },
  ];
  return (
    <div className="ticker" role="list">
      {items.map((t) => (
        <div className="tick" role="listitem" key={t.label}>
          <span className="tick-label">{t.label}</span>
          <span className="tick-value mono">{t.value}</span>
          <span className="tick-sub">{t.sub}</span>
        </div>
      ))}
    </div>
  );
}

export default function Layout() {
  const [theme, toggleTheme] = useTheme();
  const [health, setHealth] = useState(null);
  const [summary, setSummary] = useState(null);
  const location = useLocation();

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth({ mode: 'offline' }));
    api.summary().then(setSummary).catch(() => setSummary(null));
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  const live = health?.mode === 'live';
  const offline = health?.mode === 'offline';

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="BB Connect home">
            <span className="brand-mark">BB</span>
            <span className="brand-name">BB Connect</span>
          </Link>
          <nav className="nav">
            <NavLink to="/sales-orders">Sales Orders</NavLink>
            <NavLink to="/item-fulfillments"><span className="hide-sm">Item&nbsp;</span>Fulfillments</NavLink>
            <NavLink to="/about">About</NavLink>
          </nav>
          <div className="topbar-right">
            <span className={`conn ${live ? 'is-live' : offline ? 'is-off' : ''}`} title={live ? `Connected to NetSuite account ${health.account}` : undefined}>
              <span className="conn-dot" />
              {!health ? 'Connecting…' : live ? `NetSuite · ${health.account}` : offline ? 'Server offline' : 'Demo data'}
            </span>
            <button className="icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </div>
      </header>
      <Ticker summary={summary} />
      <main className="main">
        <Outlet context={{ health, summary }} />
      </main>
      <footer className="footer">
        <span>BB Connect</span>
        <span className="muted">Read-only view of NetSuite via RESTlet · <Link className="link" to="/about">About</Link>{health?.version ? ` · v${health.version}` : ''}</span>
      </footer>
    </div>
  );
}
