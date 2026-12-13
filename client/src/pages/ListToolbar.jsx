import { SearchBox } from '../components/ui.jsx';

export default function ListToolbar({ search, setSearch, params, update, placeholder }) {
  const hasDates = params.dateFrom || params.dateTo;
  return (
    <div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder={placeholder} />
      <div className="toolbar-group">
        <label className="date-field">
          <span>From</span>
          <input type="date" value={params.dateFrom} max={params.dateTo || undefined} onChange={(e) => update({ from: e.target.value })} />
        </label>
        <label className="date-field">
          <span>To</span>
          <input type="date" value={params.dateTo} min={params.dateFrom || undefined} onChange={(e) => update({ to: e.target.value })} />
        </label>
        {hasDates && <button className="btn btn-link" onClick={() => update({ from: '', to: '' })}>Clear dates</button>}
      </div>
      <label className="select-field">
        <span>Rows</span>
        <select value={params.pageSize} onChange={(e) => update({ size: e.target.value })}>
          {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    </div>
  );
}
