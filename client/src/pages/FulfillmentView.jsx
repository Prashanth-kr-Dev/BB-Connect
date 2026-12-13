import { Link, useOutletContext, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync } from '../hooks.js';
import { date, docNumber, plainText, qty } from '../format.js';
import { Address, Crumbs, Empty, ErrorBox, Field, RefreshButton, StatusBadge, nsLink } from '../components/ui.jsx';
import { BoxIcon, CheckIcon, ExternalIcon } from '../components/Icons.jsx';
import { DetailSkeleton } from './SalesOrderView.jsx';
import EmployeeCard from '../components/EmployeeCard.jsx';

/** Prefer the supervisor at the fulfillment's warehouse. */
const supervisorFirst = (items) => items.find((e) => /supervisor/i.test(e.title)) || items[0];

const STEPS = [
  { code: 'A', label: 'Picked' },
  { code: 'B', label: 'Packed' },
  { code: 'C', label: 'Shipped' },
];

export default function FulfillmentView() {
  const { id } = useParams();
  const { health } = useOutletContext();
  const { data: f, error, loading, reload } = useAsync(() => api.fulfillment(id), [id]);

  const crumbs = [{ label: 'Item Fulfillments', to: '/item-fulfillments' }, { label: f?.tranId || '…' }];

  if (error && !f) {
    return (
      <div className="page">
        <Crumbs items={crumbs} />
        <ErrorBox error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    );
  }
  if (!f) return <div className="page"><Crumbs items={crumbs} /><DetailSkeleton /></div>;

  const stepIndex = Math.max(0, STEPS.findIndex((s) => s.code === f.statusCode));
  const totalQty = f.lines.reduce((s, l) => s + l.quantity, 0);
  const totalWeight = f.packages.reduce((s, p) => s + (p.weight || 0), 0);
  const link = nsLink(health, 'fulfillment', f.id);

  return (
    <div className="page">
      <Crumbs items={crumbs} />

      <div className="detail-head">
        <div>
          <div className="eyebrow">Item Fulfillment</div>
          <div className="title-row">
            <h1 className="mono">{f.tranId}</h1>
            <StatusBadge kind="fulfillment" code={f.statusCode} label={f.status} />
          </div>
          <div className="muted">
            {f.customer} · {date(f.date)}
            {f.createdFromId && <> · from <Link className="link mono" to={`/sales-orders/${f.createdFromId}`}>{docNumber(f.createdFrom)}</Link></>}
          </div>
        </div>
        <div className="head-right">
          <div className="price">
            <span className="price-label">Units</span>
            <span className="price-value mono">{qty(totalQty)}</span>
            <span className="price-ccy">{f.lines.length} line{f.lines.length === 1 ? '' : 's'}</span>
          </div>
          <div className="head-actions">
            <RefreshButton onClick={reload} loading={loading} />
            {link && <a className="btn btn-ghost" href={link} target="_blank" rel="noreferrer"><ExternalIcon /> NetSuite</a>}
          </div>
        </div>
      </div>

      <div className="panel stepper-panel">
        <ol className="stepper">
          {STEPS.map((s, i) => (
            <li key={s.code} className={`step ${i < stepIndex ? 'is-done' : ''} ${i === stepIndex ? 'is-current' : ''}`}>
              <span className="step-dot">{i < stepIndex || (i === stepIndex && s.code === 'C') ? <CheckIcon width={14} height={14} /> : i + 1}</span>
              <span className="step-label">{s.label}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="panel">
            <div className="panel-head"><span className="card-title">Items</span><span className="muted small mono">{f.lines.length}</span></div>
            {f.lines.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th className="num narrow">#</th><th>Item</th><th className="hide-sm">Location</th><th className="num">Qty</th></tr>
                  </thead>
                  <tbody>
                    {f.lines.map((l) => (
                      <tr key={l.line}>
                        <td className="num mono muted narrow">{l.line}</td>
                        <td>
                          <div className="mono strong">{l.item}</div>
                          {l.description && <div className="muted small desc">{plainText(l.description)}</div>}
                        </td>
                        <td className="muted hide-sm">{l.location || '—'}</td>
                        <td className="num mono strong">{qty(l.quantity)} {l.units && <span className="ccy">{l.units}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No item lines" />}
          </div>

          <div className="panel">
            <div className="panel-head">
              <span className="card-title">Packages</span>
              {f.packages.length > 0 && <span className="muted small mono">{f.packages.length} · {totalWeight.toFixed(1)} kg</span>}
            </div>
            {f.packages.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Package</th><th>Tracking #</th><th className="num">Weight</th></tr></thead>
                  <tbody>
                    {f.packages.map((p, i) => (
                      <tr key={i}>
                        <td><span className="type-cell"><BoxIcon />{p.description || `Package ${i + 1}`}</span></td>
                        <td className="mono strong">{p.tracking || '—'}</td>
                        <td className="num mono">{p.weight ? `${p.weight} kg` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No packages recorded" hint={f.statusCode === 'C' ? 'Shipped without package details.' : 'Packages are added when the order is packed.'} />}
          </div>
        </div>

        <aside className="detail-side">
          <div className="panel side-card">
            <div className="card-title">Details</div>
            <div className="fields">
              <Field label="Customer">{f.customer}</Field>
              <Field label="Date" mono>{date(f.date)}</Field>
              <Field label="Created From" mono>
                {f.createdFromId ? <Link className="link" to={`/sales-orders/${f.createdFromId}`}>{docNumber(f.createdFrom)}</Link> : null}
              </Field>
              <Field label="Ship Method">{f.shipMethod}</Field>
              <Field label="Status">{f.status}</Field>
              <Field label="Lines" mono>{f.lines.length}</Field>
              <Field label="Units" mono>{qty(totalQty)}</Field>
              <Field label="Packages" mono>{f.packages.length ? `${f.packages.length} · ${totalWeight.toFixed(1)} kg` : null}</Field>
              <Field label="Tracking" mono>{f.trackingNumbers}</Field>
              <Field label="Internal ID" mono>{f.id}</Field>
              {f.memo && <Field label="Memo">{f.memo}</Field>}
            </div>
          </div>
          <EmployeeCard
            title="Warehouse Contact"
            params={{ department: 'Operations', location: f.lines[0]?.location || '__none__' }}
            choose={supervisorFirst}
            emptyText="No warehouse contact for this location."
          />
          <div className="panel side-card">
            <div className="card-title">Ship To</div>
            <Address text={f.shipAddress} />
          </div>
        </aside>
      </div>
    </div>
  );
}
