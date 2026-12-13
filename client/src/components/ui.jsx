import { Link } from 'react-router-dom';
import { toneFor } from '../status.js';
import { ChevronLeft, ChevronRight, CloseIcon, RefreshIcon, SearchIcon } from './Icons.jsx';

export function StatusBadge({ kind, code, label }) {
  if (!label) return <span className="muted">—</span>;
  return (
    <span className={`badge tone-${toneFor(kind, code)}`}>
      <span className="badge-dot" />
      {label}
    </span>
  );
}

export function Tabs({ tabs, value, onChange, counts }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const n = counts?.(t.key);
        return (
          <button
            key={t.key || 'all'}
            role="tab"
            aria-selected={value === t.key}
            className={`tab ${value === t.key ? 'is-active' : ''}`}
            onClick={() => onChange(t.key)}
          >
            {t.label}
            {n != null && <span className="tab-count mono">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <label className="search">
      <SearchIcon />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} />
      {value && (
        <button className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <CloseIcon width={14} height={14} />
        </button>
      )}
    </label>
  );
}

export function RefreshButton({ onClick, loading }) {
  return (
    <button className="btn btn-ghost" onClick={onClick} disabled={loading}>
      <RefreshIcon className={loading ? 'spin' : ''} /> Refresh
    </button>
  );
}

export function Pagination({ page, totalPages, total, pageSize, onPage }) {
  if (!total) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const pages = [];
  const add = (p) => pages.push(p);
  const win = 1;
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= win) add(p);
    else if (pages[pages.length - 1] !== '…') add('…');
  }
  return (
    <div className="pager">
      <span className="muted">
        Showing <span className="mono">{from}–{to}</span> of <span className="mono">{total}</span>
      </span>
      <div className="pager-btns">
        <button className="pg" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft /></button>
        {pages.map((p, i) =>
          p === '…' ? <span key={`e${i}`} className="pg-gap">…</span> : (
            <button key={p} className={`pg mono ${p === page ? 'is-active' : ''}`} onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined}>{p}</button>
          )
        )}
        <button className="pg" onClick={() => onPage(page + 1)} disabled={page >= totalPages} aria-label="Next page"><ChevronRight /></button>
      </div>
    </div>
  );
}

export function SkeletonRows({ cols, rows = 8 }) {
  return Array.from({ length: rows }).map((_, r) => (
    <tr key={r} className="skeleton-row">
      {Array.from({ length: cols }).map((__, c) => (
        <td key={c}><span className="skeleton" style={{ width: `${40 + ((r * 7 + c * 13) % 45)}%` }} /></td>
      ))}
    </tr>
  ));
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="state state-error" role="alert">
      <div className="state-title">Couldn’t load data</div>
      <div className="muted">{error?.message || 'Something went wrong.'}</div>
      {onRetry && <button className="btn btn-primary" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ title = 'No records found', hint }) {
  return (
    <div className="state">
      <div className="empty-art" aria-hidden="true"><span /><span /><span /></div>
      <div className="state-title">{title}</div>
      {hint && <div className="muted">{hint}</div>}
    </div>
  );
}

export function Progress({ value, label }) {
  return (
    <div className="progress" title={label}>
      <div className="progress-track"><div className="progress-bar" style={{ width: `${value}%` }} /></div>
      <span className="progress-val mono">{value}%</span>
    </div>
  );
}

export function Field({ label, children, mono }) {
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      <div className={`field-value ${mono ? 'mono' : ''}`}>{children ?? <span className="muted">—</span>}</div>
    </div>
  );
}

export function Crumbs({ items }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {items.map((it, i) => (
        <span key={i}>
          {it.to ? <Link to={it.to}>{it.label}</Link> : <span aria-current="page">{it.label}</span>}
          {i < items.length - 1 && <ChevronRight width={12} height={12} />}
        </span>
      ))}
    </nav>
  );
}

export function Address({ text }) {
  if (!text) return <span className="muted">No address</span>;
  return <div className="address">{String(text).split(/\r?\n/).map((l, i) => <div key={i}>{l}</div>)}</div>;
}

export function nsLink(health, type, id) {
  if (!health?.appBase || !id) return null;
  const path = type === 'fulfillment' ? 'itemship' : 'salesord';
  return `${health.appBase}/app/accounting/transactions/${path}.nl?id=${id}`;
}
