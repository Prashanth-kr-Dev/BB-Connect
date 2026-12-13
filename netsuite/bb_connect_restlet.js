/**
 * BB Connect — NetSuite RESTlet
 *
 * Read-only API for the BB Connect web app.
 * Deploy as a RESTlet and call with GET + ?action=<name>
 *
 *   action=ping
 *   action=summary
 *   action=listSalesOrders   q, status (A..H, comma separated), dateFrom, dateTo (YYYY-MM-DD), page, pageSize
 *   action=getSalesOrder     id
 *   action=listFulfillments  q, status (A..C, comma separated), createdFrom, dateFrom, dateTo, page, pageSize
 *   action=getFulfillment    id
 *
 * Every response is { success: true, data } or { success: false, error: { code, message } }.
 *
 * @NApiVersion 2.1
 * @NScriptType Restlet
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/record', 'N/format', 'N/runtime', 'N/log'], (search, record, format, runtime, log) => {

    // ---------------------------------------------------------------- constants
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
    const IF_STATUS = { picked: 'A', packed: 'B', shipped: 'C' };

    const TYPE_LABELS = {
        ItemShip: 'Item Fulfillment',
        CustInvc: 'Invoice',
        CashSale: 'Cash Sale',
        RtnAuth: 'Return Authorization',
        CustDep: 'Customer Deposit',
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

    const isoFromString = (s) => {
        if (!s) return null;
        try {
            return isoFromDate(format.parse({ value: s, type: format.Type.DATE }));
        } catch (e) {
            return s;
        }
    };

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

    const statusCodes = (raw, allowed) =>
        String(raw || '')
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter((s) => allowed.indexOf(s) !== -1);

    /** Builds the shared keyword / status / date filters. */
    function buildFilters(params, base, opts) {
        const f = base.slice();
        const q = String(params.q || '').trim();
        if (q) {
            f.push('AND', [`formulatext: ${opts.keywordFormula}`, 'contains', q]);
        }
        const codes = statusCodes(params.status, opts.allowedStatus);
        if (codes.length) {
            f.push('AND', ['status', 'anyof', codes.map((c) => `${opts.statusPrefix}:${c}`)]);
        }
        const from = params.dateFrom && nsDateFromIso(params.dateFrom);
        const to = params.dateTo && nsDateFromIso(params.dateTo);
        if (from) f.push('AND', ['trandate', 'onorafter', from]);
        if (to) f.push('AND', ['trandate', 'onorbefore', to]);
        return f;
    }

    /** Runs a paged search and returns one page in the standard envelope. */
    function runPage(searchObj, params, mapFn) {
        const pageSize = clampInt(params.pageSize, 20, 5, 100);
        const requested = clampInt(params.page, 1, 1, 100000);
        const paged = searchObj.runPaged({ pageSize });
        const total = paged.count;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(requested, totalPages);
        const items = [];
        if (total > 0) {
            paged.fetch({ index: page - 1 }).data.forEach((r) => items.push(mapFn(r)));
        }
        return { items, page, pageSize, total, totalPages };
    }

    // ---------------------------------------------------------------- actions
    function ping() {
        const user = runtime.getCurrentUser();
        return {
            ok: true,
            account: runtime.accountId,
            user: user.name,
            role: user.roleId,
            time: new Date().toISOString()
        };
    }

    function summary() {
        const group = (type, map) => {
            const out = { total: 0, amount: 0, byStatus: {} };
            search.create({
                type,
                filters: [['mainline', 'is', 'T']],
                columns: [
                    search.createColumn({ name: 'statusref', summary: search.Summary.GROUP }),
                    search.createColumn({ name: 'internalid', summary: search.Summary.COUNT }),
                    search.createColumn({ name: 'amount', summary: search.Summary.SUM })
                ]
            }).run().each((r) => {
                const raw = r.getValue({ name: 'statusref', summary: search.Summary.GROUP });
                const code = map[raw] || raw;
                const count = parseInt(r.getValue({ name: 'internalid', summary: search.Summary.COUNT }), 10) || 0;
                const amount = num(r.getValue({ name: 'amount', summary: search.Summary.SUM }));
                out.byStatus[code] = {
                    label: r.getText({ name: 'statusref', summary: search.Summary.GROUP }),
                    count,
                    amount
                };
                out.total += count;
                out.amount += amount;
                return true;
            });
            return out;
        };
        return {
            salesOrders: group(search.Type.SALES_ORDER, SO_STATUS),
            fulfillments: group(search.Type.ITEM_FULFILLMENT, IF_STATUS),
            currency: null // amounts are in base currency
        };
    }

    function listSalesOrders(params) {
        const s = search.create({
            type: search.Type.SALES_ORDER,
            filters: buildFilters(params, [['mainline', 'is', 'T']], {
                keywordFormula: "{tranid} || ' ' || {entity} || ' ' || {otherrefnum}",
                allowedStatus: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
                statusPrefix: 'SalesOrd'
            }),
            columns: [
                search.createColumn({ name: 'trandate', sort: search.Sort.DESC }),
                search.createColumn({ name: 'internalid', sort: search.Sort.DESC }),
                'tranid', 'entity', 'statusref', 'fxamount', 'memo', 'otherrefnum', 'shipdate',
                search.createColumn({ name: 'symbol', join: 'currency' })
            ]
        });
        return runPage(s, params, (r) => {
            const raw = r.getValue('statusref');
            return {
                id: r.id,
                tranId: r.getValue('tranid'),
                date: isoFromString(r.getValue('trandate')),
                customer: r.getText('entity'),
                customerId: r.getValue('entity'),
                status: r.getText('statusref'),
                statusCode: SO_STATUS[raw] || raw,
                total: num(r.getValue('fxamount')),
                currency: safe(() => r.getValue({ name: 'symbol', join: 'currency' })),
                memo: r.getValue('memo') || null,
                poNumber: r.getValue('otherrefnum') || null,
                shipDate: isoFromString(r.getValue('shipdate'))
            };
        });
    }

    function fulfillmentLines(ids) {
        const byId = {};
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
            columns: ['internalid', 'item', 'quantity', 'location', 'linesequencenumber',
                search.createColumn({ name: 'salesdescription', join: 'item' })]
        }).run().each((r) => {
            const key = r.getValue('internalid');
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

    function getSalesOrder(params) {
        const id = requireId(params);
        const rec = record.load({ type: record.Type.SALES_ORDER, id });
        const val = (f) => safe(() => rec.getValue({ fieldId: f }));
        const txt = (f) => safe(() => rec.getText({ fieldId: f }));

        // ---- lines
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

        // ---- related records (anything created from this order)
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
                statusCode: type === 'ItemShip' ? (IF_STATUS[raw] || raw) : raw,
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

    function listFulfillments(params) {
        const base = [['mainline', 'is', 'T']];
        const createdFrom = clampInt(params.createdFrom, 0, 1, Number.MAX_SAFE_INTEGER);
        if (createdFrom) base.push('AND', ['createdfrom', 'anyof', createdFrom]);

        const s = search.create({
            type: search.Type.ITEM_FULFILLMENT,
            filters: buildFilters(params, base, {
                keywordFormula: "{tranid} || ' ' || {entity} || ' ' || {createdfrom}",
                allowedStatus: ['A', 'B', 'C'],
                statusPrefix: 'ItemShip'
            }),
            columns: [
                search.createColumn({ name: 'trandate', sort: search.Sort.DESC }),
                search.createColumn({ name: 'internalid', sort: search.Sort.DESC }),
                'tranid', 'entity', 'createdfrom', 'statusref', 'shipmethod', 'trackingnumbers'
            ]
        });
        return runPage(s, params, (r) => {
            const raw = r.getValue('statusref');
            return {
                id: r.id,
                tranId: r.getValue('tranid'),
                date: isoFromString(r.getValue('trandate')),
                customer: r.getText('entity'),
                customerId: r.getValue('entity'),
                createdFrom: r.getText('createdfrom'),
                createdFromId: r.getValue('createdfrom'),
                status: r.getText('statusref'),
                statusCode: IF_STATUS[raw] || raw,
                shipMethod: r.getText('shipmethod') || null,
                trackingNumbers: r.getValue('trackingnumbers') || null
            };
        });
    }

    function getFulfillment(params) {
        const id = requireId(params);
        const rec = record.load({ type: record.Type.ITEM_FULFILLMENT, id });
        const val = (f) => safe(() => rec.getValue({ fieldId: f }));
        const txt = (f) => safe(() => rec.getText({ fieldId: f }));

        const lines = [];
        const count = rec.getLineCount({ sublistId: 'item' });
        for (let i = 0; i < count; i++) {
            const sv = (f) => safe(() => rec.getSublistValue({ sublistId: 'item', fieldId: f, line: i }));
            const st = (f) => safe(() => rec.getSublistText({ sublistId: 'item', fieldId: f, line: i }));
            if (sv('itemreceive') === false) continue; // unchecked lines were not fulfilled
            lines.push({
                line: i + 1,
                item: st('item') || sv('itemname'),
                itemId: sv('item'),
                description: sv('description') || sv('itemdescription'),
                quantity: num(sv('quantity')),
                location: st('location'),
                units: st('unitsdisplay') || st('units')
            });
        }

        // Package sublists differ by carrier integration
        const packages = [];
        [['package', ''], ['packageups', 'ups'], ['packagefedex', 'fedex'], ['packageusps', 'usps']].forEach(([sublistId, sfx]) => {
            const n = safe(() => rec.getLineCount({ sublistId }), 0);
            for (let i = 0; i < n; i++) {
                const sv = (f) => safe(() => rec.getSublistValue({ sublistId, fieldId: f + sfx, line: i }));
                packages.push({
                    weight: num(sv('packageweight')),
                    tracking: sv('packagetrackingnumber'),
                    description: sv('packagedescr')
                });
            }
        });

        return {
            id: String(id),
            tranId: val('tranid'),
            date: isoFromDate(val('trandate')),
            status: txt('shipstatus'),
            statusCode: val('shipstatus'),
            customer: txt('entity'),
            customerId: val('entity'),
            createdFrom: txt('createdfrom'),
            createdFromId: val('createdfrom'),
            shipMethod: txt('shipmethod'),
            shipAddress: val('shipaddress'),
            memo: val('memo'),
            lines,
            packages
        };
    }

    const ACTIONS = { ping, summary, listSalesOrders, getSalesOrder, listFulfillments, getFulfillment };

    // ---------------------------------------------------------------- entry
    const get = (params) => {
        const action = (params && params.action) || 'ping';
        try {
            const handler = ACTIONS[action];
            if (!handler) throw appError('UNKNOWN_ACTION', `Unknown action "${action}".`);
            return { success: true, data: handler(params || {}) };
        } catch (e) {
            log.error({ title: `BB Connect ${action}`, details: e });
            const code = e.name === 'SSS_MISSING_REQD_ARGUMENT' || e.name === 'RCRD_DSNT_EXIST' ? 'NOT_FOUND' : (e.name || 'ERROR');
            return { success: false, error: { code, message: e.message || String(e) } };
        }
    };

    return { get };
});
