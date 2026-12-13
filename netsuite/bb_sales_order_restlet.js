/**
 * BB Connect — Sales Order RESTlet (live data for the Sales Orders list and view)
 *
 * Read-only. Deploy as a RESTlet and call with GET + ?action=<name>
 *
 *   action=ping              → account, user and role (connection check)
 *   action=summary           → sales order counts and totals by status
 *   action=listSalesOrders   → q, status (A..H, comma separated), dateFrom, dateTo (YYYY-MM-DD), page, pageSize
 *   action=getSalesOrder     → id   (header, lines, related records, item fulfillments)
 *
 * Every response is { success: true, data } or { success: false, error: { code, message } }.
 *
 * Script ID:     customscript_bb_so_restlet
 * Deployment ID: customdeploy_bb_so_restlet
 *
 * Governance: list = 1 paged search (≈15 units); view = 1 record load + 2 searches (≈40 units).
 *
 * @NApiVersion 2.1
 * @NScriptType Restlet
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/record', 'N/format', 'N/runtime', 'N/log'], (search, record, format, runtime, log) => {

    // ---------------------------------------------------------------- constants
    /** statusref values → NetSuite's letter codes used by the web app. */
    const SO_STATUS = {
        pendingApproval: 'A',
        pendingFulfillment: 'B',
        cancelled: 'C',
        partiallyFulfilled: 'D',
        pendingBillingPartFulfilled: 'E',
        pendingBilling: 'F',
        fullyBilled: 'G',
        closed: 'H'
    };
    const SO_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    /** "pendingBilling" or "SalesOrd:F" (grouped searches in some accounts) → "F". */
    const soCode = (raw) => SO_STATUS[raw] || String(raw || '').replace(/^[A-Za-z]+:/, '');
    const ifCode = (raw) => IF_STATUS[raw] || String(raw || '').replace(/^[A-Za-z]+:/, '');
    const IF_STATUS = { picked: 'A', packed: 'B', shipped: 'C' };

    const TYPE_LABELS = {
        ItemShip: 'Item Fulfillment',
        CustInvc: 'Invoice',
        CashSale: 'Cash Sale',
        RtnAuth: 'Return Authorization',
        CustDep: 'Customer Deposit',
        CustCred: 'Credit Memo',
        PurchOrd: 'Purchase Order',
        TrnfrOrd: 'Transfer Order',
        WorkOrd: 'Work Order'
    };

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

    /** Counts and totals of sales orders by status (one grouped search). */
    function summary() {
        const out = { total: 0, amount: 0, byStatus: {} };
        search.create({
            type: search.Type.SALES_ORDER,
            filters: [['mainline', 'is', 'T']],
            columns: [
                search.createColumn({ name: 'statusref', summary: search.Summary.GROUP }),
                search.createColumn({ name: 'internalid', summary: search.Summary.COUNT }),
                search.createColumn({ name: 'amount', summary: search.Summary.SUM })
            ]
        }).run().each((r) => {
            const raw = r.getValue({ name: 'statusref', summary: search.Summary.GROUP });
            const count = parseInt(r.getValue({ name: 'internalid', summary: search.Summary.COUNT }), 10) || 0;
            const amount = num(r.getValue({ name: 'amount', summary: search.Summary.SUM }));
            out.byStatus[soCode(raw)] = {
                label: r.getText({ name: 'statusref', summary: search.Summary.GROUP }),
                count,
                amount
            };
            out.total += count;
            out.amount += amount;
            return true;
        });
        return { salesOrders: out, currency: null }; // amounts are in base currency
    }

    /** One page of sales orders, newest first. */
    function listSalesOrders(params) {
        const filters = [['mainline', 'is', 'T']];

        const q = String(params.q || '').trim();
        if (q) {
            filters.push('AND', ['formulatext: {tranid} || \' \' || {entity} || \' \' || {otherrefnum}', 'contains', q]);
        }
        const codes = String(params.status || '')
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter((s) => SO_LETTERS.indexOf(s) !== -1);
        if (codes.length) {
            filters.push('AND', ['status', 'anyof', codes.map((c) => `SalesOrd:${c}`)]);
        }
        const from = params.dateFrom && nsDateFromIso(params.dateFrom);
        const to = params.dateTo && nsDateFromIso(params.dateTo);
        if (from) filters.push('AND', ['trandate', 'onorafter', from]);
        if (to) filters.push('AND', ['trandate', 'onorbefore', to]);

        const s = search.create({
            type: search.Type.SALES_ORDER,
            filters,
            columns: [
                search.createColumn({ name: 'trandate', sort: search.Sort.DESC }),
                search.createColumn({ name: 'internalid', sort: search.Sort.DESC }),
                'tranid', 'entity', 'statusref', 'fxamount', 'memo', 'otherrefnum', 'shipdate', 'salesrep', 'currency',
                search.createColumn({ name: 'symbol', join: 'currency' })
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
                    status: r.getText('statusref'),
                    statusCode: soCode(raw),
                    total: num(r.getValue('fxamount')),
                    currency: safe(() => r.getValue({ name: 'symbol', join: 'currency' })) || r.getText('currency') || null,
                    memo: r.getValue('memo') || null,
                    poNumber: r.getValue('otherrefnum') || null,
                    shipDate: isoFromString(r.getValue('shipdate')),
                    salesRep: r.getText('salesrep') || null
                });
            });
        }
        return { items, page, pageSize, total, totalPages };
    }

    /** Item lines of the given fulfillments, in one search. */
    function fulfillmentLines(ids) {
        const byId = {};
        const seen = {};
        if (!ids.length) return byId;
        search.create({
            type: search.Type.ITEM_FULFILLMENT,
            filters: [
                ['internalid', 'anyof', ids], 'AND',
                ['mainline', 'is', 'F'], 'AND',
                ['cogs', 'is', 'F'], 'AND',
                ['shipping', 'is', 'F'], 'AND',
                ['taxline', 'is', 'F']
            ],
            columns: ['internalid', search.createColumn({ name: 'line', sort: search.Sort.ASC }), 'item', 'quantity', 'location',
                search.createColumn({ name: 'salesdescription', join: 'item' })]
        }).run().each((r) => {
            const key = r.getValue('internalid');
            // A line can come back more than once (e.g. cross-subsidiary fulfillments): keep it once.
            const line = r.getValue('line');
            if (line !== '' && line != null) {
                if (seen[key + ':' + line]) return true;
                seen[key + ':' + line] = true;
            }
            (byId[key] = byId[key] || []).push({
                item: r.getText('item'),
                itemId: r.getValue('item'),
                description: safe(() => r.getValue({ name: 'salesdescription', join: 'item' })),
                quantity: Math.abs(num(r.getValue('quantity'))),
                location: r.getText('location') || null
            });
            return true;
        });
        return byId;
    }

    /** Full sales order: header, lines, related records and item fulfillments. */
    function getSalesOrder(params) {
        const id = requireId(params);
        const rec = record.load({ type: record.Type.SALES_ORDER, id });
        const val = (f) => safe(() => rec.getValue({ fieldId: f }));
        const txt = (f) => safe(() => rec.getText({ fieldId: f }));

        // ---- item lines
        const lines = [];
        const count = rec.getLineCount({ sublistId: 'item' });
        for (let i = 0; i < count; i++) {
            const sv = (f) => safe(() => rec.getSublistValue({ sublistId: 'item', fieldId: f, line: i }));
            const st = (f) => safe(() => rec.getSublistText({ sublistId: 'item', fieldId: f, line: i }));
            const itemType = sv('itemtype');
            if (itemType === 'EndGroup') continue;
            lines.push({
                line: i + 1,
                item: st('item'),
                itemId: sv('item'),
                itemType,
                description: sv('description'),
                quantity: num(sv('quantity')),
                quantityFulfilled: num(sv('quantityfulfilled')),
                quantityBilled: num(sv('quantitybilled')),
                rate: num(sv('rate')),
                amount: num(sv('amount')),
                location: st('location'),
                units: st('units')
            });
        }

        // ---- related records: every transaction created from this order
        const related = [];
        const fulfillmentHeaders = [];
        search.create({
            type: search.Type.TRANSACTION,
            filters: [['createdfrom', 'anyof', id], 'AND', ['mainline', 'is', 'T']],
            columns: [
                search.createColumn({ name: 'trandate', sort: search.Sort.ASC }),
                'type', 'tranid', 'statusref', 'fxamount', 'shipmethod', 'trackingnumbers'
            ]
        }).run().each((r) => {
            const type = r.getValue('type');
            const raw = r.getValue('statusref');
            const row = {
                id: r.id,
                type,
                typeLabel: TYPE_LABELS[type] || r.getText('type'),
                tranId: r.getValue('tranid'),
                date: isoFromString(r.getValue('trandate')),
                status: r.getText('statusref'),
                statusCode: type === 'ItemShip' ? ifCode(raw) : raw,
                amount: num(r.getValue('fxamount'))
            };
            related.push(row);
            if (type === 'ItemShip') {
                fulfillmentHeaders.push(Object.assign({}, row, {
                    shipMethod: r.getText('shipmethod') || null,
                    trackingNumbers: r.getValue('trackingnumbers') || null
                }));
            }
            return true;
        });

        const linesById = fulfillmentLines(fulfillmentHeaders.map((f) => f.id));
        const fulfillments = fulfillmentHeaders.map((f) => ({
            id: f.id,
            tranId: f.tranId,
            date: f.date,
            status: f.status,
            statusCode: f.statusCode,
            shipMethod: f.shipMethod,
            trackingNumbers: f.trackingNumbers,
            lines: linesById[f.id] || []
        }));

        return {
            id: String(id),
            tranId: val('tranid'),
            date: isoFromDate(val('trandate')),
            status: val('status'),
            statusCode: val('orderstatus'),
            customer: txt('entity'),
            customerId: val('entity'),
            currency: val('currencysymbol') || txt('currency'),
            memo: val('memo'),
            poNumber: val('otherrefnum'),
            shipDate: isoFromDate(val('shipdate')),
            salesRep: txt('salesrep'),
            location: txt('location'),
            terms: txt('terms'),
            shipMethod: txt('shipmethod'),
            billAddress: val('billaddress'),
            shipAddress: val('shipaddress'),
            subtotal: num(val('subtotal')),
            discount: num(val('discounttotal')),
            tax: num(val('taxtotal')),
            shipping: num(val('altshippingcost')),
            total: num(val('total')),
            lines,
            related,
            fulfillments
        };
    }

    const ACTIONS = { ping, summary, listSalesOrders, getSalesOrder };

    // ---------------------------------------------------------------- entry point
    const get = (params) => {
        const action = (params && params.action) || 'ping';
        try {
            const handler = ACTIONS[action];
            if (!handler) throw appError('UNKNOWN_ACTION', `Unknown action "${action}". Use: ${Object.keys(ACTIONS).join(', ')}.`);
            return { success: true, data: handler(params || {}) };
        } catch (e) {
            log.error({ title: `BB Connect SO ${action}`, details: e });
            const notFound = e.name === 'SSS_MISSING_REQD_ARGUMENT' || e.name === 'RCRD_DSNT_EXIST' || e.name === 'INVALID_RCRD_TYPE';
            return { success: false, error: { code: notFound ? 'NOT_FOUND' : (e.name || 'ERROR'), message: e.message || String(e) } };
        }
    };

    return { get };
});
