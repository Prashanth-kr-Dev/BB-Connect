import { useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync } from '../hooks.js';
import { amount, date } from '../format.js';
import { SO_TABS } from '../status.js';
import { Empty, ErrorBox, Pagination, RefreshButton, SkeletonRows, StatusBadge, Tabs } from '../components/ui.jsx';
import { ChevronRight } from '../components/Icons.jsx';
import { useListParams } from './useListParams.js';
import ListToolbar from './ListToolbar.jsx';

const COLS = 8;

export default function SalesOrders() {
  const navigate = useNavigate();
  const { summary } = useOutletContext();
  const { params, search, setSearch, update } = useListParams();
  const { data, error, loading, reload } = useAsync(
    () => api.salesOrders(params),
    [params.q, params.status, params.dateFrom, params.dateTo, params.page, params.pageSize]
  );

  const counts = (key) => {
    const by = summary?.salesOrders?.byStatus;
    if (!by) return null;
    if (!key) return summary.salesOrders.total;
    return key.split(',').reduce((s, k) => s + (by[k]?.count || 0), 0);
  };

  const open = (row) => navigate(`/sales-orders/${row.id}`);
  const rows = data?.items || [];
  const filtered = params.q || params.status || params.dateFrom || params.dateTo;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Sales Orders</h1>
          <p className="muted">Every sales order in NetSuite, with its fulfillment progress and related records.</p>
        </div>
        <RefreshButton onClick={reload} loading={loading} />
      </div>

      <Tabs tabs={SO_TABS} value={params.status} onChange={(status) => update({ status })} counts={counts} />

      <div className="panel">
        <ListToolbar search={search} setSearch={setSearch} params={params} update={update} placeholder="Search order #, customer or PO #" />

        {error && !data ? (
          <ErrorBox error={error} onRetry={reload} />
        ) : (
          <div className={`table-wrap ${loading && data ? 'is-loading' : ''}`}>
            <table className="table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th className="hide-sm">PO #</th>
                  <th>Status</th>
                  <th className="hide-md">Ship Date</th>
                  <th className="num">Amount</th>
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
                      <td className="mono muted hide-sm">{r.poNumber || '—'}</td>
                      <td><StatusBadge kind="order" code={r.statusCode} label={r.status} /></td>
                      <td className="mono muted hide-md">{date(r.shipDate)}</td>
                      <td className="num mono strong">{amount(r.total)} <span className="ccy">{r.currency}</span></td>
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
