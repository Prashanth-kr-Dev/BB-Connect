/**
 * BB Connect — Item Fulfillment RESTlet (live data for the Item Fulfillments list and view)
 *
 * Read-only. Deploy as a RESTlet and call with GET + ?action=<name>
 *
 *   action=ping              → account, user and role (connection check)
 *   action=summary           → item fulfillment counts by status (Picked / Packed / Shipped)
 *   action=listFulfillments  → q, status (A..C, comma separated), createdFrom (sales order id),
 *                              dateFrom, dateTo (YYYY-MM-DD), page, pageSize
 *   action=getFulfillment    → id   (header, item lines, packages, ship-to)
 *
 * Every response is { success: true, data } or { success: false, error: { code, message } }.
 *
 * Script ID:     customscript_bb_if_restlet
 * Deployment ID: customdeploy_bb_if_restlet
 *
 * Governance: list = 1 paged search (≈15 units); view = 2 searches (≈20 units).
 * Read with searches only, so the role needs just Delivery Note / Item Fulfillment: View.
 *
 * @NApiVersion 2.1
 * @NScriptType Restlet
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/format', 'N/runtime', 'N/log'], (search, format, runtime, log) => {

    // ---------------------------------------------------------------- constants
    /** statusref / shipstatus values → letter codes used by the web app. */
    const IF_STATUS = { picked: 'A', packed: 'B', shipped: 'C' };
    const IF_LETTERS = ['A', 'B', 'C'];
    const IF_LABELS = { A: 'Picked', B: 'Packed', C: 'Shipped' };
    /** "shipped" or "ItemShip:C" (grouped searches in some accounts) → "C". */
    const ifCode = (raw) => IF_STATUS[raw] || String(raw || '').replace(/^[A-Za-z]+:/, '');

    // ---------------------------------------------------------------- helpers
    const appError = (code, message) => {
        const e = new Error(message);
        e.name = code;
        return e;
    };

    const clampInt = (v, def, min, max) => {
        const n = parseInt(v, 10);
        return isNaN(n) ? def : Math.min(max, Math.max(min, n));
    };

    const num = (v) => {
        const n = parseFloat(v);
        return isNaN(n) ? 0 : n;
    };

    const safe = (fn, fallback = null) => {
        try {
            const v = fn();
            return v === undefined || v === '' ? fallback : v;
        } catch (e) {
            return fallback;
        }
    };

    const pad = (n) => (n < 10 ? '0' : '') + n;

    const isoFromDate = (d) =>
        d instanceof Date && !isNaN(d.getTime())
            ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
            : null;

    /** Search results return dates as text in the user's date format. */
    const isoFromString = (s) => {
        if (!s) return null;
        try {
            return isoFromDate(format.parse({ value: s, type: format.Type.DATE }));
        } catch (e) {
            return s;
        }
    };

    /** YYYY-MM-DD → date text in the user's format, for search filters. */
    const nsDateFromIso = (iso) => {
        const parts = String(iso || '').split('-').map(Number);
        if (parts.length !== 3 || parts.some(isNaN)) return null;
        return format.format({ value: new Date(parts[0], parts[1] - 1, parts[2]), type: format.Type.DATE });
    };

    const requireId = (params) => {
        const id = clampInt(params.id, 0, 1, Number.MAX_SAFE_INTEGER);
        if (!id) throw appError('INVALID_ID', 'A numeric "id" parameter is required.');
        return id;
    };

    // ---------------------------------------------------------------- actions
    function ping() {
        const user = runtime.getCurrentUser();
        return {
            ok: true,
            account: runtime.accountId,
            user: user.name,
            role: user.roleId,
            script: runtime.getCurrentScript().id,
            time: new Date().toISOString()
        };
    }

    /** Counts of item fulfillments by status (one grouped search). */
    function summary() {
        const out = { total: 0, amount: 0, byStatus: {} };
        search.create({
            type: search.Type.ITEM_FULFILLMENT,
            filters: [['mainline', 'is', 'T']],
            columns: [
                search.createColumn({ name: 'statusref', summary: search.Summary.GROUP }),
                search.createColumn({ name: 'internalid', summary: search.Summary.COUNT })
            ]
        }).run().each((r) => {
            const raw = r.getValue({ name: 'statusref', summary: search.Summary.GROUP });
            const count = parseInt(r.getValue({ name: 'internalid', summary: search.Summary.COUNT }), 10) || 0;
            out.byStatus[ifCode(raw)] = {
                label: r.getText({ name: 'statusref', summary: search.Summary.GROUP }),
                count,
                amount: 0
            };
            out.total += count;
            return true;
        });
        return { fulfillments: out };
    }

    /** One page of item fulfillments, newest first. Optional createdFrom = sales order id. */
    function listFulfillments(params) {
        const filters = [['mainline', 'is', 'T']];

        const createdFrom = clampInt(params.createdFrom, 0, 1, Number.MAX_SAFE_INTEGER);
        if (createdFrom) filters.push('AND', ['createdfrom', 'anyof', createdFrom]);

        const q = String(params.q || '').trim();
        if (q) {
            filters.push('AND', ['formulatext: {tranid} || \' \' || {entity} || \' \' || {createdfrom}', 'contains', q]);
        }
        const codes = String(params.status || '')
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter((s) => IF_LETTERS.indexOf(s) !== -1);
        if (codes.length) {
            filters.push('AND', ['status', 'anyof', codes.map((c) => `ItemShip:${c}`)]);
        }
        const from = params.dateFrom && nsDateFromIso(params.dateFrom);
        const to = params.dateTo && nsDateFromIso(params.dateTo);
        if (from) filters.push('AND', ['trandate', 'onorafter', from]);
        if (to) filters.push('AND', ['trandate', 'onorbefore', to]);

        const s = search.create({
            type: search.Type.ITEM_FULFILLMENT,
            filters,
            columns: [
                search.createColumn({ name: 'trandate', sort: search.Sort.DESC }),
                search.createColumn({ name: 'internalid', sort: search.Sort.DESC }),
                'tranid', 'entity', 'createdfrom', 'statusref', 'shipmethod', 'trackingnumbers'
            ]
        });

        const pageSize = clampInt(params.pageSize, 20, 5, 100);
        const paged = s.runPaged({ pageSize });
        const total = paged.count;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(clampInt(params.page, 1, 1, 100000), totalPages);
        const items = [];
        if (total > 0) {
            paged.fetch({ index: page - 1 }).data.forEach((r) => {
                const raw = r.getValue('statusref');
                items.push({
                    id: r.id,
                    tranId: r.getValue('tranid'),
                    date: isoFromString(r.getValue('trandate')),
                    customer: r.getText('entity'),
                    customerId: r.getValue('entity'),
                    createdFrom: r.getText('createdfrom'),
                    createdFromId: r.getValue('createdfrom'),
                    status: r.getText('statusref'),
                    statusCode: ifCode(raw),
                    shipMethod: r.getText('shipmethod') || null,
                    trackingNumbers: r.getValue('trackingnumbers') || null
                });
            });
        }
        return { items, page, pageSize, total, totalPages };
    }

    /** Runs a search; if an optional column is not available in this account, retries without it. */
    const runAll = (type, filters, columns, optional) => {
        const rows = [];
        const exec = (cols) => search.create({ type, filters, columns: cols }).run().each((r) => { rows.push(r); return true; });
        try {
            exec(columns.concat(optional || []));
        } catch (e) {
            if (!optional || !optional.length) throw e;
            rows.length = 0;
            exec(columns);
        }
        return rows;
    };

    /**
     * Full item fulfillment: header, fulfilled lines and tracking.
     * Read with searches only: loading the record needs "Fulfill Sales Orders" (Edit),
     * while searches need only the Item Fulfillment / Delivery Note (View) permission.
     */
    /**
     * debug=1: every non-main line row with extra columns (no other filters), to see why
     * a line comes back twice or not at all. Read-only; the web app never sends it.
     */
    function debugLines(id) {
        const filters = [['internalid', 'anyof', id], 'AND', ['mainline', 'is', 'F']];
        const cols = ['line', 'item', 'quantity', 'location', 'account', 'accounttype', 'subsidiary', 'posting',
            'cogs', 'shipping', 'taxline', 'transactionlinetype', 'linesequencenumber', 'lineuniquekey',
            'amount', 'quantityshiprecv', 'itemtype'];
        const read = (r, c) => {
            const v = safe(() => r.getValue(c));
            const t = safe(() => r.getText(c));
            return t && t !== v ? `${v} (${t})` : v;
        };
        // Keep only the columns this account accepts, then read all rows in one search.
        const ok = [];
        const rejected = {};
        cols.forEach((c) => {
            try {
                search.create({ type: search.Type.ITEM_FULFILLMENT, filters, columns: [c] }).run().getRange({ start: 0, end: 1 });
                ok.push(c);
            } catch (e) {
                rejected[c] = e.message;
            }
        });
        const rows = [];
        search.create({ type: search.Type.ITEM_FULFILLMENT, filters, columns: ok }).run().each((r) => {
            const row = {};
            ok.forEach((c) => { row[c] = read(r, c); });
            rows.push(row);
            return true;
        });
        return { rows, rejected };
    }

    function getFulfillment(params) {
        const id = requireId(params);
        if (params.debug) return { id: String(id), debug: debugLines(id) };

        // ---- header
        const head = runAll(search.Type.ITEM_FULFILLMENT,
            [['internalid', 'anyof', id], 'AND', ['mainline', 'is', 'T']],
            ['tranid', 'trandate', 'statusref', 'entity', 'createdfrom', 'shipmethod', 'trackingnumbers'],
            ['shipaddress', 'memo'])[0];
        if (!head) throw appError('NOT_FOUND', `Item fulfillment ${id} was not found.`);
        const hv = (f) => safe(() => head.getValue(f));
        const ht = (f) => safe(() => head.getText(f));

        // ---- item lines
        const lines = runAll(search.Type.ITEM_FULFILLMENT,
            [['internalid', 'anyof', id], 'AND', ['mainline', 'is', 'F'], 'AND',
                ['cogs', 'is', 'F'], 'AND', ['shipping', 'is', 'F'], 'AND', ['taxline', 'is', 'F']],
            [search.createColumn({ name: 'line', sort: search.Sort.ASC }), 'item', 'quantity', 'location',
                search.createColumn({ name: 'salesdescription', join: 'item' })],
            ['memo', 'unit']
        ).filter((r, i, all) => {
            // A line can come back more than once (e.g. cross-subsidiary fulfillments): keep it once.
            const n = r.getValue('line');
            return n === '' || n == null || all.findIndex((o) => o.getValue('line') === n) === i;
        }).map((r, i) => ({
            line: i + 1,
            item: r.getText('item'),
            itemId: r.getValue('item'),
            description: safe(() => r.getValue('memo')) || safe(() => r.getValue({ name: 'salesdescription', join: 'item' })),
            quantity: Math.abs(num(r.getValue('quantity'))),
            location: r.getText('location') || null,
            units: safe(() => r.getText('unit')) || safe(() => r.getValue('unit'))
        }));

        // ---- packages: package sublists are not searchable; show one per tracking number
        const tracking = String(hv('trackingnumbers') || '').replace(/<br\s*\/?>/gi, ' ').split(/[\s,]+/).filter(Boolean);
        const trackingNumbers = tracking.join(' ') || null;
        const packages = tracking.map((t) => ({ weight: 0, tracking: t, description: null }));

        const raw = hv('statusref');
        const code = ifCode(raw);
        return {
            id: String(id),
            tranId: hv('tranid'),
            date: isoFromString(hv('trandate')),
            status: ht('statusref') || IF_LABELS[code] || null,
            statusCode: code,
            customer: ht('entity'),
            customerId: hv('entity'),
            createdFrom: ht('createdfrom'),
            createdFromId: hv('createdfrom'),
            shipMethod: ht('shipmethod'),
            trackingNumbers,
            shipAddress: hv('shipaddress'),
            memo: hv('memo'),
            lines,
            packages
        };
    }

    const ACTIONS = { ping, summary, listFulfillments, getFulfillment };

    // ---------------------------------------------------------------- entry point
    const get = (params) => {
        const action = (params && params.action) || 'ping';
        try {
            const handler = ACTIONS[action];
            if (!handler) throw appError('UNKNOWN_ACTION', `Unknown action "${action}". Use: ${Object.keys(ACTIONS).join(', ')}.`);
            return { success: true, data: handler(params || {}) };
        } catch (e) {
            log.error({ title: `BB Connect IF ${action}`, details: e });
            const notFound = e.name === 'SSS_MISSING_REQD_ARGUMENT' || e.name === 'RCRD_DSNT_EXIST' || e.name === 'INVALID_RCRD_TYPE';
            return { success: false, error: { code: notFound ? 'NOT_FOUND' : (e.name || 'ERROR'), message: e.message || String(e) } };
        }
    };

    return { get };
});
