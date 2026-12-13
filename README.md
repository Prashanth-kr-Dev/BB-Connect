# BB Connect

A black & white, exchange-style web portal for **NetSuite Sales Orders and Item Fulfillments**, connected through **two RESTlets**, one for each section.

- **Sales Orders**: a list with status tabs, search, date range and paging. The detail view shows line items with fulfilled and billed progress, the order's **Item Fulfillments listed below the items**, all **Related Records** (fulfillments, invoices, cash sales, returns…), addresses and totals.
- **Item Fulfillments**: a list with Picked / Packed / Shipped tabs. The detail view shows a status stepper, items, packages with tracking, the ship-to address and a link back to the sales order.
- Live summary ticker, dark/light theme, responsive layout, shareable URLs (filters live in the query string).
- Built-in **demo mode**, so the app runs before NetSuite is connected.

```
bb-connect/
├─ netsuite/
│  ├─ bb_sales_order_restlet.js       ← RESTlet for the Sales Orders list + view (upload to NetSuite)
│  ├─ bb_item_fulfillment_restlet.js  ← RESTlet for the Item Fulfillments list + view (upload to NetSuite)
│  └─ bb_connect_restlet.js           ← older all-in-one RESTlet, no longer used by the app
├─ server/                          ← Node/Express API, signs RESTlet calls with OAuth 1.0a (TBA)
│  └─ src/{index,config,netsuite,mock}.js
├─ client/                          ← React + Vite web app
│  └─ src/{pages,components,...}
└─ .env.example
```

Browser → `/api/*` (Express) → Sales Order RESTlet / Item Fulfillment RESTlet (OAuth 1.0a, HMAC-SHA256) → NetSuite.
The NetSuite tokens never reach the browser.

---

## Open in Visual Studio Code

1. Unzip, then **File → Open Folder…** and pick `bb-connect`. Accept the recommended extensions if VS Code asks.
2. **Terminal → Run Task… → Install all**. You only need to do this once.
3. Press **F5** and choose **BB Connect (API + Web)**. The API starts with the debugger attached, and the web app opens in your browser.
4. Test it:
   - **Terminal → Run Task… → Test API** runs 11 end-to-end checks.
   - Open `api.http` and click **Send Request** on any call. This needs the REST Client extension.
   - After you fill in `.env`, **Terminal → Run Task… → Ping NetSuite** confirms the live connection.

You can set breakpoints anywhere in `server/src`, for example in `netsuite.js`, to inspect the RESTlet requests and responses.

## 1. Run it (demo data)

Requires Node 18.17+.

```bash
npm run setup      # installs root, server and client deps
npm run dev        # API on :4000, web app on http://localhost:5173
```

With no credentials in `.env`, the app serves demo data. The top bar shows **Demo data**.

## 2. Set up NetSuite

1. **Enable features**: *Setup → Company → Enable Features → SuiteCloud*. Turn on **Client SuiteScript**, **Server SuiteScript** and **Token-Based Authentication**.
2. **Upload the Sales Order RESTlet**: *Documents → Files → SuiteScripts*. Upload `netsuite/bb_sales_order_restlet.js`.
   This RESTlet powers the **Sales Orders list and view** and nothing else (actions `ping`, `summary`, `listSalesOrders`, `getSalesOrder`).
3. **Create the script**: *Customization → Scripting → Scripts → New*. Pick the file and save it as a RESTlet.
   - Name: *BB Connect Sales Orders*. ID: `_bb_so_restlet`, which becomes `customscript_bb_so_restlet`.
4. **Deploy it**: on the script, click **Deploy Script**.
   - ID: `_bb_so_restlet`, which becomes `customdeploy_bb_so_restlet`.
   - Status: **Released**. Log Level: **Error**. Audience: the role below.
   - Copy the **External URL**. You can paste it into `NS_SO_RESTLET_URL`.
   - **Repeat steps 2–4 for the Item Fulfillment RESTlet**: upload `netsuite/bb_item_fulfillment_restlet.js`,
     name it *BB Connect Item Fulfillments*, script ID `_bb_if_restlet` → `customscript_bb_if_restlet`,
     deployment ID `_bb_if_restlet` → `customdeploy_bb_if_restlet`. It powers the **Item Fulfillments list and view**
     (actions `ping`, `summary`, `listFulfillments`, `getFulfillment`). Its External URL can go in `NS_IF_RESTLET_URL`.
5. **Create a role**, for example *BB Connect API*, with:
   - *Transactions*: Sales Order **View**, Item Fulfillment **View**, Invoice **View**, Find Transaction **View**
   - *Lists*: Customers **View**, Items **View**, Locations **View**
   - *Setup*: Log in using Access Tokens **Full**
   - If you use OneWorld, give the role access to the right subsidiaries.
6. **Integration record**: *Setup → Integration → Manage Integrations → New*.
   - Check **Token-Based Authentication** and uncheck TBA authorization flow / OAuth 2.0.
   - Save, then copy the **Consumer Key and Secret**. They are shown only once.
7. **Access token**: *Setup → Users/Roles → Access Tokens → New*. Choose the integration, a user and the role from step 5.
   - Copy the **Token ID and Secret**.

## 3. Connect the app

```bash
cp .env.example .env
```

```ini
NS_ACCOUNT_ID=1234567_SB1          # Setup → Company → Company Information
NS_CONSUMER_KEY=...
NS_CONSUMER_SECRET=...
NS_TOKEN_ID=...
NS_TOKEN_SECRET=...
NS_SO_RESTLET_SCRIPT_ID=customscript_bb_so_restlet
NS_SO_RESTLET_DEPLOY_ID=customdeploy_bb_so_restlet
NS_IF_RESTLET_SCRIPT_ID=customscript_bb_if_restlet
NS_IF_RESTLET_DEPLOY_ID=customdeploy_bb_if_restlet
# NS_SO_RESTLET_URL= / NS_IF_RESTLET_URL=   External URLs from the deployments (optional)
```

That is all: with the credentials filled in, **Sales Orders and Item Fulfillments both go live automatically**. Employees stay on demo data.

Restart `npm run dev`. The server prints where each section gets its data:

```
  Sales Orders    →  NetSuite 1234567_SB1 (customscript_bb_so_restlet)
  Fulfillments    →  NetSuite 1234567_SB1 (customscript_bb_if_restlet)
  Employees       →  demo data
```

The top bar shows **NetSuite · 1234567_SB1**, and each sales order gets an **Open in NetSuite** button.

Check the connection: `npm --prefix server run ping`. It calls **both RESTlets** and prints your user, the number of sales orders and fulfillments, and the latest of each. The **About** page has a **Test** button that pings both.

To keep one section on demo data while credentials are set, use `SALES_ORDERS_MODE=mock` or `FULFILLMENTS_MODE=mock`
(for example, if you have deployed only one of the two RESTlets so far).

## 4. Production

```bash
npm run build      # builds client/dist
npm start          # Express serves the API and the built app on $PORT
```

Put it behind HTTPS and your own login (for example SSO at a reverse proxy). The app has **no user login of its own**, and anyone who can open it can read the orders.

---

## API

| App endpoint | Source | RESTlet action | Params |
|---|---|---|---|
| `GET /api/health` | server | — | — |
| `GET /api/ping` | **Sales Order RESTlet** | `ping` | — |
| `GET /api/ping/fulfillments` | **Item Fulfillment RESTlet** | `ping` | — |
| `GET /api/summary` | both RESTlets | `summary` | — |
| `GET /api/sales-orders` | **Sales Order RESTlet** | `listSalesOrders` | `q, status, dateFrom, dateTo, page, pageSize` |
| `GET /api/sales-orders/:id` | **Sales Order RESTlet** | `getSalesOrder` | `id` |
| `GET /api/item-fulfillments` | **Item Fulfillment RESTlet** | `listFulfillments` | `q, status, createdFrom, dateFrom, dateTo, page, pageSize` |
| `GET /api/item-fulfillments/:id` | **Item Fulfillment RESTlet** | `getFulfillment` | `id` |
| `GET /api/employees` | dummy data | — | `q, department, location, salesRep, page, pageSize` |
| `GET /api/employees/:id` | dummy data | — | `id` |

`npm test` also runs the **live path against a fake NetSuite** (`server/test/live-restlet.test.js`): it checks the OAuth 1.0a signature the way NetSuite does, that sales order calls go to `customscript_bb_so_restlet` and fulfillment calls to `customscript_bb_if_restlet`, that filters are passed through, and that NetSuite errors map to clear API errors.

> If only sales orders are live (`FULFILLMENTS_MODE=mock`), a live order still lists its real fulfillments below its items, and their links open the fulfillment **in NetSuite**, because the app's fulfillment pages would show demo data.

**Employees** are dummy data for now (`server/src/employees.js`) and never come from NetSuite. The sales order page shows the sales rep's card, and the fulfillment page shows the warehouse contact for the first line's location. To go live later, add `listEmployees` / `getEmployee` actions to the RESTlet and call them from `employees.js` with the same shapes.

The **About** page (`/about`) shows the data source, a connection test, status codes, endpoints and the team.

**Status codes** follow NetSuite's letters.

- Sales Order: `A` Pending Approval · `B` Pending Fulfillment · `C` Cancelled · `D` Partially Fulfilled · `E` Pending Billing/Partially Fulfilled · `F` Pending Billing · `G` Billed · `H` Closed
- Item Fulfillment: `A` Picked · `B` Packed · `C` Shipped

You can pass more than one, separated by commas: `status=D,E`.

Responses always look like `{ "success": true, "data": … }` or `{ "success": false, "error": { "code", "message" } }`.

## Customising

- **Columns / fields**: add them in the RESTlet (search `columns` or `rec.getValue`), then show them in the matching page under `client/src/pages`. Add them to `server/src/mock.js` too if you want demo mode to show them.
- **Theme**: all colours are CSS variables at the top of `client/src/styles.css`.
- **Governance**: list pages use one paged search. A sales order detail uses one record load plus two searches, so it stays well within RESTlet limits.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `INVALID_LOGIN_ATTEMPT` | Check the account ID format (`_SB1` for sandbox), the keys and the token. The token's role must have *Log in using Access Tokens*. Check the Login Audit Trail in NetSuite for the reason. |
| `INSUFFICIENT_PERMISSION` | Add the missing *View* permission to the token's role. |
| HTTP 403 / deployment not found | The deployment must be **Released**, and the role must be in its Audience. |
| Empty related records | The role needs *View* on those transaction types (Invoice, Return Authorization, …). |
