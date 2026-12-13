import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync } from '../hooks.js';
import { date, docNumber } from '../format.js';
import { IF_TABS } from '../status.js';
import { Empty, ErrorBox, Pagination, RefreshButton, SkeletonRows, StatusBadge, Tabs } from '../components/ui.jsx';
import { ChevronRight } from '../components/Icons.jsx';
import { useListParams } from './useListParams.js';
import ListToolbar from './ListToolbar.jsx';

const COLS = 8;

export default function Fulfillments() {
  const navigate = useNavigate();
  const { summary } = useOutletContext();
  const { params, search, setSearch, update } = useListParams();
  const { data, error, loading, reload } = useAsync(
    () => api.fulfillments(params),
    [params.q, params.status, params.dateFrom, params.dateTo, params.page, params.pageSize]
  );

  const counts = (key) => {
    const ff = summary?.fulfillments;
    if (!ff) return null;
    return key ? ff.byStatus[key]?.count || 0 : ff.total;
  };

  const open = (row) => navigate(`/item-fulfillments/${row.id}`);
  const rows = data?.items || [];
  const filtered = params.q || params.status || params.dateFrom || params.dateTo;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Item Fulfillments</h1>
          <p className="muted">Picks, packs and shipments created from sales orders.</p>
        </div>
        <RefreshButton onClick={reload} loading={loading} />
      </div>

      <Tabs tabs={IF_TABS} value={params.status} onChange={(status) => update({ status })} counts={counts} />

      <div className="panel">
        <ListToolbar search={search} setSearch={setSearch} params={params} update={update} placeholder="Search fulfillment #, customer or order #" />

        {error && !data ? (
          <ErrorBox error={error} onRetry={reload} />
        ) : (
          <div className={`table-wrap ${loading && data ? 'is-loading' : ''}`}>
            <table className="table">
              <thead>
                <tr>
                  <th>Fulfillment #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Sales Order</th>
                  <th className="hide-md">Ship Method</th>
                  <th className="hide-sm">Tracking</th>
                  <th>Status</th>
                  <th aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {!data && loading ? (
                  <SkeletonRows cols={COLS} />
                ) : rows.length === 0 ? (
                  <tr><td colSpan={COLS}><Empty hint={filtered ? 'Try a different search, status or date range.' : undefined} /></td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="row-link" tabIndex={0} onClick={() => open(r)} onKeyDown={(e) => e.key === 'Enter' && open(r)}>
                      <td className="mono strong">{r.tranId}</td>
                      <td className="mono muted">{date(r.date)}</td>
                      <td className="ellipsis">{r.customer}</td>
                      <td className="mono">
                        {r.createdFromId ? (
                          <Link className="link" to={`/sales-orders/${r.createdFromId}`} onClick={(e) => e.stopPropagation()}>{docNumber(r.createdFrom)}</Link>
                        ) : '—'}
                      </td>
                      <td className="muted hide-md">{r.shipMethod || '—'}</td>
                      <td className="mono muted hide-sm ellipsis">{r.trackingNumbers || '—'}</td>
                      <td><StatusBadge kind="fulfillment" code={r.statusCode} label={r.status} /></td>
                      <td className="chev"><ChevronRight /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination {...data} onPage={(page) => update({ page }, false)} />}
      </div>
    </div>
  );
}
