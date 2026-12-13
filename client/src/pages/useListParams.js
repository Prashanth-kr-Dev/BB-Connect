import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebounced } from '../hooks.js';

/** Keeps list filters in the URL so views are shareable and survive back/forward. */
export function useListParams() {
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState(sp.get('q') || '');
  const q = useDebounced(search.trim());

  const params = {
    q: sp.get('q') || '',
    status: sp.get('status') || '',
    dateFrom: sp.get('from') || '',
    dateTo: sp.get('to') || '',
    page: Number(sp.get('page')) || 1,
    pageSize: Number(sp.get('size')) || 20,
  };

  const update = (patch, resetPage = true) => {
    const next = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v === '' || v == null ? next.delete(k) : next.set(k, String(v))));
    if (resetPage && !('page' in patch)) next.delete('page');
    setSp(next, { replace: true });
  };

  useEffect(() => {
    if (q !== params.q) update({ q });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return { params, search, setSearch, update };
}
