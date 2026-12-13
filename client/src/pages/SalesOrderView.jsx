import { useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync } from '../hooks.js';
import { amount, date, money, pct, plainText, qty } from '../format.js';
import { Address, Crumbs, Empty, ErrorBox, Field, Progress, RefreshButton, StatusBadge, nsLink } from '../components/ui.jsx';
import { ChevronRight, ExternalIcon, FileIcon, TruckIcon } from '../components/Icons.jsx';
import EmployeeCard from '../components/EmployeeCard.jsx';

const sameName = (name) => (items) => items.find((e) => e.name.toLowerCase() === String(name).trim().toLowerCase());

const NON_ITEM = ['Description', 'Subtotal', 'Group', 'EndGroup'];

/**
 * Fulfillment pages only know fulfillments from the same source as the order.
 * With live sales orders but demo fulfillments, open them in NetSuite instead.
 */
function fulfillmentHref(health, id) {
  const s = health?.sources;
  if (!s || s.salesOrders === s.fulfillments) return { to: `/item-fulfillments/${id}` };
  const href = nsLink(health, 'fulfillment', id);
  return href ? { href } : null;
}

function FulfillmentLink({ health, id, className, children }) {
  const t = fulfillmentHref(health, id);
  if (!t) return <span className={className}>{children}</span>;
  if (t.href) return <a className={className} href={t.href} target="_blank" rel="noreferrer">{children}</a>;
  return <Link className={className} to={t.to}>{children}</Link>;
}

export default function SalesOrderView() {
  const { id } = useParams();
  const { health } = useOutletContext();
  const { data: so, error, loading, reload } = useAsync(() => api.salesOrder(id), [id]);
  const [tab, setTab] = useState('items');

  const crumbs = [{ label: 'Sales Orders', to: '/sales-orders' }, { label: so?.tranId || '…' }];

  if (error && !so) {
    return (
      <div className="page">
        <Crumbs items={crumbs} />
        <ErrorBox error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    );
  }
  if (!so) return <div className="page"><Crumbs items={crumbs} /><DetailSkeleton /></div>;

  const itemLines = so.lines.filter((l) => !NON_ITEM.includes(l.itemType));
  const ordered = itemLines.reduce((s, l) => s + l.quantity, 0);
  const fulfilled = itemLines.reduce((s, l) => s + l.quantityFulfilled, 0);
  const billed = itemLines.reduce((s, l) => s + l.quantityBilled, 0);
  const others = so.related.filter((r) => r.type !== 'ItemShip');
  const link = nsLink(health, 'order', so.id);

  const tabs = [
    { key: 'items', label: 'Items', count: itemLines.length },
    { key: 'related', label: 'Related Records', count: so.related.length },
    { key: 'address', label: 'Addresses' },
  ];

  return (
    <div className="page">
      <Crumbs items={crumbs} />

      <div className="detail-head">
        <div>
          <div className="eyebrow">Sales Order</div>
          <div className="title-row">
            <h1 className="mono">{so.tranId}</h1>
            <StatusBadge kind="order" code={so.statusCode} label={so.status} />
          </div>
          <div className="muted">{so.customer} · {date(so.date)}</div>
        </div>
        <div className="head-right">
          <div className="price">
            <span className="price-label">Total</span>
            <span className="price-value mono">{amount(so.total)}</span>
            <span className="price-ccy">{so.currency}</span>
          </div>
          <div className="head-actions">
            <RefreshButton onClick={reload} loading={loading} />
            {link && <a className="btn btn-ghost" href={link} target="_blank" rel="noreferrer"><ExternalIcon /> NetSuite</a>}
          </div>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat">
          <div className="stat-label">Fulfilled</div>
          <div className="stat-value mono">{qty(fulfilled)} <span className="muted">/ {qty(ordered)}</span></div>
          <Progress value={pct(fulfilled, ordered)} />
        </div>
        <div className="stat">
          <div className="stat-label">Billed</div>
          <div className="stat-value mono">{qty(billed)} <span className="muted">/ {qty(ordered)}</span></div>
          <Progress value={pct(billed, ordered)} />
        </div>
        <div className="stat">
          <div className="stat-label">Fulfillments</div>
          <div className="stat-value mono">{so.fulfillments.length}</div>
          <div className="stat-sub muted">{so.fulfillments.filter((f) => f.statusCode === 'C').length} shipped</div>
        </div>
        <div className="stat">
          <div className="stat-label">Other records</div>
          <div className="stat-value mono">{others.length}</div>
          <div className="stat-sub muted">{others.length ? [...new Set(others.map((o) => o.typeLabel))].join(', ') : 'none yet'}</div>
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="panel">
            <div className="tabs tabs-inset" role="tablist">
              {tabs.map((t) => (
                <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab ${tab === t.key ? 'is-active' : ''}`} onClick={() => setTab(t.key)}>
                  {t.label}{t.count != null && <span className="tab-count mono">{t.count}</span>}
                </button>
              ))}
            </div>

            {tab === 'items' && <ItemsTable lines={so.lines} currency={so.currency} />}
            {tab === 'related' && <RelatedTable rows={so.related} currency={so.currency} health={health} />}
            {tab === 'address' && (
              <div className="address-grid">
                <div className="card"><div className="card-title">Bill To</div><Address text={so.billAddress} /></div>
                <div className="card"><div className="card-title">Ship To</div><Address text={so.shipAddress} /></div>
              </div>
            )}
          </div>

          <div className="panel" id="item-fulfillments">
            <div className="panel-head">
              <span className="card-title">Item Fulfillments <span className="tab-count mono">{so.fulfillments.length}</span></span>
              {so.fulfillments.length > 0 && (
                <span className="muted small">
                  {['A', 'B', 'C']
                    .map((c) => [c, so.fulfillments.filter((f) => f.statusCode === c).length])
                    .filter(([, n]) => n)
                    .map(([c, n]) => `${n} ${{ A: 'picked', B: 'packed', C: 'shipped' }[c]}`)
                    .join(' · ')}
                </span>
              )}
            </div>
            <FulfillmentCards list={so.fulfillments} health={health} />
          </div>
        </div>

        <aside className="detail-side">
          <div className="panel side-card">
            <div className="card-title">Order Summary</div>
            <dl className="totals">
              <div><dt>Subtotal</dt><dd className="mono">{amount(so.subtotal)}</dd></div>
              <div><dt>Discount</dt><dd className="mono">{amount(so.discount)}</dd></div>
              <div><dt>Shipping</dt><dd className="mono">{amount(so.shipping)}</dd></div>
              <div><dt>Tax</dt><dd className="mono">{amount(so.tax)}</dd></div>
              <div className="totals-grand"><dt>Total</dt><dd className="mono">{money(so.total, so.currency)}</dd></div>
            </dl>
          </div>
          <EmployeeCard
            title="Sales Rep"
            params={so.salesRep ? { q: so.salesRep } : { q: '__none__' }}
            choose={sameName(so.salesRep || '')}
            emptyText={so.salesRep ? `${so.salesRep} isn’t in the employee directory.` : 'No sales rep on this order.'}
          />
          <div className="panel side-card">
            <div className="card-title">Details</div>
            <div className="fields">
              <Field label="Customer">{so.customer}</Field>
              <Field label="Order Date" mono>{date(so.date)}</Field>
              <Field label="PO #" mono>{so.poNumber}</Field>
              <Field label="Ship Date" mono>{so.shipDate ? date(so.shipDate) : null}</Field>
              <Field label="Ship Method">{so.shipMethod}</Field>
              <Field label="Sales Rep">{so.salesRep}</Field>
              <Field label="Location">{so.location}</Field>
              <Field label="Terms">{so.terms}</Field>
              <Field label="Currency" mono>{so.currency}</Field>
              <Field label="Status">{so.status}</Field>
              <Field label="Lines" mono>{itemLines.length}</Field>
              <Field label="Internal ID" mono>{so.id}</Field>
              {so.memo && <Field label="Memo">{so.memo}</Field>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ItemsTable({ lines }) {
  if (!lines.length) return <Empty title="No item lines" />;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="num narrow">#</th>
            <th>Item</th>
            <th className="num">Qty</th>
            <th className="hide-sm">Fulfilled</th>
            <th className="num hide-md">Billed</th>
            <th className="num hide-sm">Rate</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) =>
            NON_ITEM.includes(l.itemType) ? (
              <tr key={l.line} className="row-note"><td /><td colSpan={6} className="muted desc">{plainText(l.description) || l.item}</td></tr>
            ) : (
              <tr key={l.line}>
                <td className="num mono muted narrow">{l.line}</td>
                <td>
                  <div className="mono strong">{l.item}</div>
                  {l.description && <div className="muted small desc">{plainText(l.description)}</div>}
                </td>
                <td className="num mono">{qty(l.quantity)}</td>
                <td className="hide-sm">
                  <div className="cell-progress">
                    <span className="mono small">{qty(l.quantityFulfilled)}</span>
                    <Progress value={pct(l.quantityFulfilled, l.quantity)} />
                  </div>
                </td>
                <td className="num mono hide-md">{qty(l.quantityBilled)}</td>
                <td className="num mono muted hide-sm">{amount(l.rate)}</td>
                <td className="num mono strong">{amount(l.amount)}</td>
              </tr>
            )
          )}
        </tbody>
      </table>
    </div>
  );
}

function FulfillmentCards({ list, health }) {
  if (!list.length) return <Empty title="No item fulfillments yet" hint="Fulfillments appear here once items are picked in NetSuite." />;
  return (
    <div className="ff-list">
      {list.map((f) => (
        <div className="ff-card" key={f.id}>
          <div className="ff-head">
            <div className="ff-title">
              <span className="ff-icon"><TruckIcon /></span>
              <div>
                <FulfillmentLink health={health} id={f.id} className="mono strong link">{f.tranId}</FulfillmentLink>
                <div className="muted small">{date(f.date)}{f.shipMethod ? ` · ${f.shipMethod}` : ''}</div>
              </div>
            </div>
            <div className="ff-meta">
              <StatusBadge kind="fulfillment" code={f.statusCode} label={f.status} />
              {fulfillmentHref(health, f.id) && <FulfillmentLink health={health} id={f.id} className="btn btn-ghost btn-sm">View <ChevronRight width={14} height={14} /></FulfillmentLink>}
            </div>
          </div>
          <table className="table table-compact">
            <thead><tr><th>Item</th><th className="hide-sm">Location</th><th className="num">Qty</th></tr></thead>
            <tbody>
              {f.lines.map((l, i) => (
                <tr key={i}>
                  <td><span className="mono">{l.item}</span>{l.description && <span className="muted small"> — {plainText(l.description).split('\n')[0]}</span>}</td>
                  <td className="muted hide-sm">{l.location || '—'}</td>
                  <td className="num mono strong">{qty(l.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {f.trackingNumbers && <div className="ff-foot muted small">Tracking <span className="mono">{f.trackingNumbers}</span></div>}
        </div>
      ))}
    </div>
  );
}

function RelatedTable({ rows, currency, health }) {
  if (!rows.length) return <Empty title="No related records" hint="Fulfillments, invoices and other transactions created from this order show up here." />;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr><th>Type</th><th>Number</th><th>Date</th><th>Status</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.type}-${r.id}`}>
              <td>
                <span className="type-cell">
                  {r.type === 'ItemShip' ? <TruckIcon /> : <FileIcon />}
                  {r.typeLabel}
                </span>
              </td>
              <td className="mono strong">
                {r.type === 'ItemShip' ? <FulfillmentLink health={health} id={r.id} className="link">{r.tranId}</FulfillmentLink> : r.tranId}
              </td>
              <td className="mono muted">{date(r.date)}</td>
              <td><StatusBadge kind={r.type === 'ItemShip' ? 'fulfillment' : 'other'} code={r.statusCode} label={r.status} /></td>
              <td className="num mono">{r.type === 'ItemShip' ? <span className="muted">—</span> : <>{amount(r.amount)} <span className="ccy">{currency}</span></>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="detail-skeleton">
      <span className="skeleton" style={{ width: 90, height: 12 }} />
      <span className="skeleton" style={{ width: 260, height: 34, marginTop: 10 }} />
      <span className="skeleton" style={{ width: 200, height: 14, marginTop: 10 }} />
      <div className="stat-row" style={{ marginTop: 28 }}>
        {[0, 1, 2, 3].map((i) => <div className="stat" key={i}><span className="skeleton" style={{ width: '60%', height: 12 }} /><span className="skeleton" style={{ width: '40%', height: 22, marginTop: 10 }} /></div>)}
      </div>
      <div className="panel" style={{ marginTop: 16, height: 320 }} />
    </div>
  );
}
