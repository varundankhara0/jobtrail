# Project Report: Amazon Seller Intelligence – Cloud AI Platform

## 1. Abstract

Small Amazon sellers usually see their sales, but not their real profit. Referral fees, shipping, ads, refunds and damaged returns are spread over many reports. This project brings them together in one web application for a single seller.

The seller enters products, orders, returns, purchase orders and ad campaigns through simple forms. The system keeps stock up to date, calculates profit for the store and for every SKU, raises alerts, forecasts demand for 7 and 30 days, and writes prioritised recommendations. The recommendations come from statistical methods that run on the server, so no paid AI service or internet connection is needed for them.

The application uses Node.js, Express, MongoDB and plain HTML, CSS and JavaScript, and runs on one port.

## 2. Objectives

1. Show the true net profit of the store and of each product after every cost.
2. Keep stock correct automatically when orders, returns and deliveries are recorded.
3. Warn early about low stock, high return rates, wasteful ads and loss-making products.
4. Forecast demand and suggest restock quantities from past sales.
5. Let the seller test a price or cost change before making it.
6. Keep working in a demo even when the database is not available.

## 3. Scope and future scope

### In scope

- One seller account with a protected login
- Dashboard, products, inventory, orders, returns, advertising, profit and AI insights
- Manual data entry through forms, in INR
- Local MongoDB, MongoDB Atlas, or a local JSON file

### Not included

Multiple users and roles, sign-up, password reset, orders with several products, customer details and tracking, an AI chatbot, CSV import, and CSV or PDF export.

### Future scope

- Import orders and fees through the Amazon Selling Partner API
- Seasonal forecasting models once more than a year of data exists
- Optional cloud AI to explain insights in more detail (`LLM_API_KEY` is reserved for this)
- Referral fees as a percentage by category
- Email or WhatsApp alerts

## 4. System architecture

```
 Browser (HTML, CSS, JavaScript modules, Chart.js)
        │  JSON over HTTP, login cookie
        ▼
 Express server, port 3000
   ├─ Middleware    security headers, login check, central error handler
   ├─ Routes        validate input, call a service, return JSON
   ├─ Services      profit · stock · orders · returns · ads · alerts · forecast · AI
   └─ Data store    one small interface: find, create, updateOne, deleteMany …
          ├─ MongoDB through Mongoose     (normal mode)
          └─ data/mock-db.json            (fallback mode)
```

**How a request flows.** When an order is saved, the route checks every field. The order service removes the units from stock in one atomic step that only succeeds if enough units are left. It then saves the order with a copy of the product's current costs, and writes a row in the stock history.

**Two stores, one set of rules.** The JSON store checks each record with the same Mongoose schemas as MongoDB. Validation, defaults and unique keys therefore behave the same in both modes.

**Cost snapshot.** Each order keeps the COGS and fees from the day it was entered. If the supplier raises a price later, past profit does not change.

### Main formulas

| Figure | Formula |
|---|---|
| Net profit | Revenue − (COGS + referral + shipping + packaging + closing fees + ad spend + refunds + return fees) |
| COGS after returns | COGS of units sold − COGS of `Sellable` returns |
| Margin | Net profit ÷ revenue × 100 |
| ROI | Net profit ÷ COGS × 100 |
| GST inside a price | Price × GST ÷ (100 + GST) |
| Break-even price | COGS + all fees per unit (plus GST in "Without GST" view) |
| Break-even ACOS | Profit per unit before ads ÷ selling price × 100 |
| ACOS / ROAS | Ad spend ÷ ad sales × 100 / ad sales ÷ ad spend |
| CTR / CPC | Clicks ÷ impressions × 100 / ad spend ÷ clicks |
| Return rate | Units returned ÷ units sold × 100 |
| Days of stock left | Stock ÷ average daily sales of the last 30 days |
| Reorder by | Today + days left − lead time (7 days if not set) |
| Suggested quantity | Average daily sales × (lead time + 30) + reorder level − stock − units on the way |

`Unsellable` returns stay in COGS, because the item is lost. `Needs Check` returns also stay in COGS until the seller decides. Cancelled orders are ignored in every figure.

### Stock status rules

Checked in this order:

| Status | Rule |
|---|---|
| Out of Stock | Stock is 0 |
| Low Stock | Stock is at or below the reorder level |
| Overstock | More than 90 days of stock |
| Reorder Soon | Days left are within the lead time plus 7 days, or stock is within 25% of the reorder level |
| In Stock | Everything else |

### Offline AI engine

| Method | Use |
|---|---|
| 14-day moving average and linear regression, averaged | Demand forecast for 7 and 30 days, from up to 60 days of history |
| Standard deviation of past errors (±1.28) | The "likely range" around the forecast, about 80% |
| Z-score against the other SKUs | A return rate is unusual if it is above 5% and at least 1.5 standard deviations above the average of the other SKUs, or at least double it. Needs 10 or more units sold |
| Break-even comparison | Ad advice: pause or cut bids above break-even, scale when ACOS is far below it |
| Target margin of 15% | Price suggestions, at most 10% per step |

Each card has a priority: High, Medium or Low. `Mark done` hides a card for 7 days and `Dismiss` for 30 days. After that, it returns on the next refresh if the problem is still there.

### Security

- The password is stored as a bcrypt hash. Failed logins are limited to 10 in 15 minutes.
- The session is a signed JWT in an `HttpOnly`, `SameSite=Strict` cookie, so page scripts cannot read it and other sites cannot use it.
- Every page and API route needs a login, except the login page and its files.
- Input is checked against a list of allowed fields. Unknown fields are dropped.
- The interface escapes all stored text, and a Content Security Policy blocks unknown scripts.

## 5. MongoDB data dictionary

Every collection also has `_id`, `createdAt` and `updatedAt`. Amounts are in ₹.

### `users`

| Field | Type | Notes |
|---|---|---|
| name | String | From `SELLER_NAME` |
| email | String | Unique |
| passwordHash | String | bcrypt |

### `products`

| Field | Type | Notes |
|---|---|---|
| sku | String | Unique, cannot change |
| asin | String | 10 letters or digits |
| title, category | String | Required |
| brand, variant, supplierName, notes | String | Optional |
| sellingPrice | Number | Includes GST |
| cogs, referralFee, shippingFee | Number | Per unit |
| packagingFee, closingFee | Number | Optional, per unit |
| gstPercent | Number | 0 to 100 |
| fulfillmentType | String | `FBA`, `FBM` |
| stockQty | Number | Never below 0 |
| reorderLevel | Number | |
| leadTimeDays | Number | Optional |
| imageUrl, listingUrl | String | Optional http(s) links |
| status | String | `Active`, `Inactive` |

### `stock_movements`

| Field | Type | Notes |
|---|---|---|
| productId | ObjectId | → products |
| sku | String | |
| type | String | `Order`, `Return`, `Restock`, `Damaged`, `Manual Adjustment` |
| qtyChange | Number | Positive or negative |
| balanceAfter | Number | Stock after the change |
| note, reference | String | Reference is an order ID or PO number |
| date | Date | |

### `purchase_orders`

| Field | Type | Notes |
|---|---|---|
| poNumber | String | Unique, generated if empty |
| productId, sku | ObjectId, String | → products |
| supplierName, note | String | |
| qty, unitCost | Number | |
| orderDate, expectedDate, receivedDate | Date | |
| status | String | `Ordered`, `In Transit`, `Received` |

### `orders`

| Field | Type | Notes |
|---|---|---|
| orderId | String | Unique |
| productId, sku | ObjectId, String | → products |
| qty, unitPrice | Number | |
| fulfillmentType | String | `FBA`, `FBM` |
| status | String | `Pending`, `Shipped`, `Delivered`, `Returned`, `Cancelled` |
| orderDate | Date | |
| unitCosts | Object | COGS, fees and GST % at the time of the order |

### `returns`

| Field | Type | Notes |
|---|---|---|
| orderId | String | → orders.orderId |
| productId, sku | ObjectId, String | → products |
| qty, refundAmount, returnFee | Number | |
| reason | String | One of 8 fixed reasons |
| condition | String | `Sellable`, `Unsellable`, `Needs Check` |
| returnDate, note | Date, String | |
| unitCogs, gstPercent | Number | Copied from the order |

### `ad_campaigns`

| Field | Type | Notes |
|---|---|---|
| name | String | |
| productId, sku | ObjectId, String | → products |
| impressions, clicks, adSpend, adSales | Number | Totals for one budget period |
| budgetType, budgetAmount | String, Number | `Daily`, `Monthly` |
| status | String | `Active`, `Paused` |
| date | Date | The spend counts on this day |

CTR, CPC, ACOS and ROAS are calculated when read, not stored.

### `ai_insights`

| Field | Type | Notes |
|---|---|---|
| key | String | Unique: rule plus SKU or campaign |
| category | String | `Inventory`, `Pricing`, `Ads`, `Returns`, `Profit`, `Forecast` |
| priority | String | `High`, `Medium`, `Low` |
| title, message, action | String | |
| sku, productId | String, ObjectId | Empty for store-wide insights |
| status | String | `Active`, `Done`, `Dismissed` |
| statusChangedAt, generatedAt | Date | |

## 6. REST API endpoints

All routes start with `/api` and need a login, except `POST /auth/login` and `POST /auth/logout`. `range` is `7d`, `30d`, `90d` or `all`. Lists accept `sort` and `dir` (`asc`, `desc`) where a page offers sorting.

| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/login` | Log in |
| POST | `/auth/logout` | Log out |
| GET | `/auth/me` | Current user and storage mode |
| GET | `/dashboard?range=` | KPIs, sales trend, categories, alerts |
| GET | `/products?search=&category=&fulfillment=&status=` | List products |
| GET | `/products/:id` | One product with lifetime figures |
| POST | `/products` | Add a product |
| PUT | `/products/:id` | Edit a product |
| PATCH | `/products/:id/status` | Archive or activate |
| PATCH | `/products/:id/notes` | Save personal notes |
| DELETE | `/products/:id` | Delete a product without history |
| GET | `/inventory?search=&status=` | Stock levels and restock advice |
| POST | `/inventory/:productId/adjust` | Add or remove stock with a reason |
| GET | `/inventory/movements?search=&type=&page=` | Stock history |
| GET, POST | `/purchase-orders` | List or create purchase orders |
| PATCH | `/purchase-orders/:id/status` | Change status. `Received` adds stock |
| DELETE | `/purchase-orders/:id` | Delete an order that has not arrived |
| GET | `/orders?search=&status=&range=&fulfillment=&category=&page=` | List orders |
| POST | `/orders` | Add an order |
| PUT | `/orders/:id` | Edit an order |
| PATCH | `/orders/:id/status` | Change only the status |
| DELETE | `/orders/:id` | Delete a wrong entry |
| GET | `/returns?sku=&orderId=&reason=&condition=&range=&page=` | List returns |
| GET | `/returns/analytics?range=` | Totals, reasons, return rate per SKU |
| POST | `/returns` | Add a return |
| PUT | `/returns/:id` | Edit a return |
| PATCH | `/returns/:id/condition` | Decide a `Needs Check` item |
| DELETE | `/returns/:id` | Delete a wrong entry |
| GET | `/ads?search=&status=&range=&highAcos=` | List campaigns with metrics |
| POST | `/ads` | Add a campaign |
| PUT, DELETE | `/ads/:id` | Edit or delete a campaign |
| PATCH | `/ads/:id/status` | Pause or resume |
| GET | `/profit?range=&gst=include\|exclude` | Store P&L and profit per SKU |
| POST | `/profit/simulate` | What-if calculation, saves nothing |
| GET | `/insights` | Saved insights |
| POST | `/insights/refresh` | Analyse the data again |
| PATCH | `/insights/:id` | Mark done, dismiss or reactivate |
| GET | `/insights/forecast?productId=` | History and 30-day forecast |

Errors have one format: `{ "error": "message", "fields": { "qty": "message" } }`. Status codes are 400 for invalid input, 401 for no login, 404 for not found, 409 for a conflict such as too little stock, 429 for too many failed logins, and 503 when the database connection is lost.

## 7. Testing checklist

### Automated

`npm test` runs 33 tests on a temporary store: profit formulas, stock rules, forecasting, anomaly detection, ad metrics, validation, and the complete API including login, overselling and double clicks.

To run the API tests on MongoDB, use a database whose name ends in `_test`. The tests empty it.

In PowerShell:

```powershell
$env:FORCE_JSON_DB='false'; $env:MONGODB_URI='mongodb://127.0.0.1:27017/amazon_seller_test'; npm test
```

These settings stay active in that window. Close it before you start the app again.

In Bash:

```bash
FORCE_JSON_DB=false MONGODB_URI=mongodb://127.0.0.1:27017/amazon_seller_test npm test
```

### Manual

| # | Step | Expected result |
|---|---|---|
| 1 | Open `/` without logging in | The login page appears |
| 2 | Log in with a wrong password | "Wrong email or password" |
| 3 | Change the dashboard range | Cards and charts change |
| 4 | Add a product with an existing SKU | The SKU field shows an error |
| 5 | Delete a product that has orders | The app offers to archive it |
| 6 | Add an order for 2 units | Stock drops by 2 and an `Order` movement appears |
| 7 | Add an order larger than the stock | It is refused and shows the available quantity |
| 8 | Cancel a Pending order | Stock is restored |
| 9 | Add a `Needs Check` return, then choose `Sellable` | Stock rises only after the choice |
| 10 | Mark a purchase order `Received` | Units are added and a `Restock` movement appears |
| 11 | Add a campaign with spend and no ad sales | "High ACOS" appears in the dashboard alerts |
| 12 | Change the price in the simulator | Profit changes, the product does not |
| 13 | Switch to "Without GST" | A GST line appears and profit is lower |
| 14 | Mark an insight as done and refresh | It stays in the Done list |
| 15 | Stop MongoDB and restart the server | The app runs with the "Offline mode" notice |
| 16 | Open the app on a phone-sized window | The menu becomes a drawer and tables scroll inside their box |

## 8. Limitations

- Data is entered by hand. Nothing is read from Amazon.
- Fees are fixed ₹ amounts per unit. In the simulator, change the referral fee yourself when you change the price.
- The simulator treats every returned unit as resellable.
- GST in "Without GST" view covers GST on sales only. Input tax credit on purchases and fees is not calculated, so this is not a tax return.
- Average daily sales always divide by 30 days. A new product therefore looks slower than it is during its first month.
- The forecast does not know about festivals, price changes or stock-outs.
- Returns, orders and ads count on their own dates. In a short range, a return can belong to an order from an earlier period.
- Damaged stock is removed from inventory but is not a line in the profit statement.
- Analytics read all records into memory. This suits a small store, but a very large one would need MongoDB aggregation.
- An order and its stock change are two separate writes with an undo step, not a database transaction.
- MongoDB and the JSON file are not synchronised. If MongoDB stops while the app is running, requests fail with a clear message until it returns or the server is restarted.

## 9. Viva questions and answers

**1. Why does an order store a copy of the product's costs?**
Costs change over time. If profit used the current product cost, raising the COGS today would change last month's profit. The copy in `unitCosts` keeps past results fixed.

**2. How do you stop two orders from selling the same last unit?**
Stock is reduced with one `findOneAndUpdate`. Its filter requires `stockQty` to be at least the ordered quantity, and `$inc` reduces it in the same step. MongoDB applies updates to one document one at a time, so the second request finds no match and gets a 409 error. An automated test sends two orders at once to prove this.

**3. What is the difference between ACOS and break-even ACOS?**
ACOS is ad spend divided by ad sales. Break-even ACOS is the profit margin before ads. If a product keeps 37% of its price after costs, an ad can use up to 37% of the sale. Above that, every ad sale loses money, so the campaign is flagged.

**4. Is this really AI if no language model is used?**
It uses classic data analysis: linear regression and moving averages to predict demand, z-scores to find unusual return rates, and rules that turn the results into advice. The benefits are that it is free, works offline and every result can be explained. A language model could be added later to improve the wording.

**5. How does the app keep working without MongoDB?**
The services never call Mongoose directly. They use a small interface with methods such as `find` and `updateOne`. At start, the app tries MongoDB for 4 seconds. If that fails, it loads a second version of the interface that saves to a JSON file and uses the same schemas for validation. The rest of the code does not notice the difference.
