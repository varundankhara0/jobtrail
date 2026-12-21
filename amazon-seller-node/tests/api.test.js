import './setup.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

const { createApp } = await import('../src/app.js');
const { ensureSeller } = await import('../src/services/accountService.js');
const { closeStore, connectStore, db } = await import('../src/store/index.js');
const { dayKey, today } = await import('../src/utils/dates.js');

let server;
let base;
let cookie = '';

async function call(method, path, body) {
  const response = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: { cookie, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const isJson = response.headers.get('content-type')?.includes('json');
  return { status: response.status, headers: response.headers, body: isJson ? await response.json() : await response.text() };
}

before(async () => {
  await connectStore();
  for (const collection of Object.values(db)) await collection.deleteMany({});
  await ensureSeller();
  await new Promise((resolve) => {
    server = createApp().listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  for (const collection of Object.values(db)) await collection.deleteMany({});
  server.close();
  await closeStore();
});

const day = dayKey(today());
const productBody = {
  sku: 'test-1', asin: 'B0TEST0001', title: 'Test product', category: 'Toys', sellingPrice: 100, cogs: 40,
  referralFee: 10, shippingFee: 10, fulfillmentType: 'FBA', stockQty: 50, reorderLevel: 10,
};
let product;
const stockNow = async () => (await call('GET', `/api/products/${product._id}`)).body.product.stockQty;
const newOrder = (orderId, qty, extra = {}) =>
  call('POST', '/api/orders', {
    orderId, productId: product._id, qty, unitPrice: 100, fulfillmentType: 'FBA', status: 'Pending', orderDate: day, ...extra,
  });
const newReturn = (orderId, qty, condition, extra = {}) =>
  call('POST', '/api/returns', { orderId, qty, refundAmount: qty * 100, returnFee: 5, reason: 'Other', condition, returnDate: day, ...extra });

test('everything needs a login', async () => {
  for (const path of ['dashboard', 'products', 'inventory', 'inventory/movements', 'purchase-orders', 'orders', 'returns', 'returns/analytics', 'ads', 'profit', 'insights', 'insights/forecast', 'auth/me']) {
    assert.equal((await call('GET', `/api/${path}`)).status, 401, path);
  }
  const page = await call('GET', '/');
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/login');
  assert.equal((await call('GET', '/js/app.js')).status, 302);
});

test('login', async () => {
  assert.equal((await call('POST', '/api/auth/login', { email: 'owner@example.test', password: 'wrong' })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { email: { $ne: '' }, password: { $ne: '' } })).status, 400);
  const response = await call('POST', '/api/auth/login', { email: 'Owner@Example.test', password: 'Test-only-123' });
  assert.equal(response.status, 200);
  const setCookie = response.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  cookie = setCookie.split(';')[0];
  assert.equal((await call('GET', '/api/auth/me')).status, 200);
  const user = await db.users.findOne({ email: 'owner@example.test' });
  assert.match(user.passwordHash, /^\$2b\$/);
});

test('products: create, validate, duplicate SKU, edit', async () => {
  const created = await call('POST', '/api/products', productBody);
  assert.equal(created.status, 201);
  product = created.body;
  assert.equal(product.sku, 'TEST-1');
  assert.equal((await call('POST', '/api/products', productBody)).body.fields.sku, 'SKU already exists');
  const invalid = await call('POST', '/api/products', { sku: 'X', sellingPrice: -1, imageUrl: 'javascript:alert(1)' });
  assert.equal(invalid.status, 400);
  for (const field of ['asin', 'title', 'sellingPrice', 'imageUrl']) assert.ok(invalid.body.fields[field], field);

  const edited = await call('PUT', `/api/products/${product._id}`, { ...productBody, title: 'New title', stockQty: 999, sku: 'HACK' });
  assert.equal(edited.body.title, 'New title');
  assert.equal(edited.body.stockQty, 50);
  assert.equal(edited.body.sku, 'TEST-1');
  assert.equal((await call('GET', '/api/products/not-an-id')).status, 404);
  assert.equal((await call('GET', '/api/products?search=new%20TITLE')).body.items.length, 1);
  assert.equal((await call('GET', '/api/products?search=zzz')).body.items.length, 0);
});

test('orders take stock, and refuse more than is available', async () => {
  assert.equal((await newOrder('ORD-1', 10)).status, 201);
  assert.equal(await stockNow(), 40);
  assert.equal((await newOrder('ORD-1', 1)).status, 409);
  assert.equal(await stockNow(), 40);
  assert.equal((await newOrder('ORD-BIG', 41)).status, 409);
  assert.equal((await newOrder('ORD-0', 0)).status, 400);
  assert.equal((await newOrder('ORD-F', 1, { orderDate: '2999-01-01' })).status, 400);
  assert.equal(await stockNow(), 40);
});

test('two orders at the same moment cannot oversell', async () => {
  const results = await Promise.all([newOrder('RACE-1', 30), newOrder('RACE-2', 30)]);
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  assert.equal(await stockNow(), 10);
  const winner = results.find((result) => result.status === 201).body;
  assert.equal((await call('DELETE', `/api/orders/${winner._id}`)).status, 200);
  assert.equal(await stockNow(), 40);
});

test('cancelling restores stock once, and only before shipping', async () => {
  const pending = (await newOrder('ORD-2', 5)).body;
  assert.equal(await stockNow(), 35);
  const cancel = () => call('PATCH', `/api/orders/${pending._id}/status`, { status: 'Cancelled' });
  const results = await Promise.all([cancel(), cancel()]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(await stockNow(), 40);

  const shipped = (await newOrder('ORD-3', 2, { status: 'Shipped' })).body;
  assert.equal((await call('PATCH', `/api/orders/${shipped._id}/status`, { status: 'Cancelled' })).status, 409);
  assert.equal(await stockNow(), 38);
});

test('changing the order quantity moves the difference', async () => {
  const order = (await newOrder('ORD-4', 3)).body;
  const edit = (qty) => call('PUT', `/api/orders/${order._id}`, { qty, unitPrice: 100, fulfillmentType: 'FBA', status: 'Pending', orderDate: day });
  assert.equal(await stockNow(), 35);
  await edit(5);
  assert.equal(await stockNow(), 33);
  await edit(1);
  assert.equal(await stockNow(), 37);
  assert.equal((await edit(500)).status, 409);
  await call('DELETE', `/api/orders/${order._id}`);
  assert.equal(await stockNow(), 38);
});

test('returns: conditions, limits and stock', async () => {
  const pending = await newReturn('ORD-1', 1, 'Sellable');
  assert.match(pending.body.fields.orderId, /Pending/);
  const order = (await call('GET', '/api/orders?search=ORD-1')).body.items.find((item) => item.orderId === 'ORD-1');
  await call('PATCH', `/api/orders/${order._id}/status`, { status: 'Delivered' });

  assert.equal((await newReturn('NOPE', 1, 'Sellable')).status, 400);
  assert.equal((await newReturn('ORD-1', 11, 'Sellable')).status, 400);
  assert.equal((await newReturn('ORD-1', 1, 'Sellable', { refundAmount: 101 })).status, 400);
  assert.equal((await newReturn('ORD-1', 1, 'Sellable', { returnDate: '2020-01-01' })).status, 400);

  await newReturn('ORD-1', 2, 'Sellable');
  assert.equal(await stockNow(), 40);
  await newReturn('ORD-1', 1, 'Unsellable');
  assert.equal(await stockNow(), 40);
  const held = (await newReturn('ORD-1', 3, 'Needs Check')).body;
  assert.equal(await stockNow(), 40);
  const check = () => call('PATCH', `/api/returns/${held._id}/condition`, { condition: 'Sellable' });
  assert.deepEqual((await Promise.all([check(), check()])).map((result) => result.status).sort(), [200, 409]);
  assert.equal(await stockNow(), 43);

  const status = async () => (await db.orders.findOne({ orderId: 'ORD-1' })).status;
  assert.equal(await status(), 'Delivered');
  const last = (await newReturn('ORD-1', 4, 'Sellable')).body;
  assert.equal(await status(), 'Returned');
  assert.equal((await newReturn('ORD-1', 1, 'Sellable')).status, 400);
  assert.equal((await call('DELETE', `/api/orders/${order._id}`)).status, 409);
  await call('DELETE', `/api/returns/${last._id}`);
  assert.equal(await status(), 'Delivered');
  assert.equal(await stockNow(), 43);
});

test('marking an order Returned creates a return to check', async () => {
  const order = (await call('GET', '/api/orders?search=ORD-3')).body.items[0];
  assert.equal((await call('PATCH', `/api/orders/${order._id}/status`, { status: 'Returned' })).body.status, 'Returned');
  const [item] = (await call('GET', '/api/returns?orderId=ORD-3')).body.items;
  assert.equal(item.condition, 'Needs Check');
  assert.equal(item.qty, 2);
  assert.equal(await stockNow(), 43);
});

test('stock adjustments', async () => {
  const adjust = (qtyChange, type) => call('POST', `/api/inventory/${product._id}/adjust`, { qtyChange, type, note: 'n' });
  assert.equal((await adjust(5, 'Restock')).body.stockQty, 48);
  assert.equal((await adjust(-3, 'Damaged')).body.stockQty, 45);
  assert.equal((await adjust(3, 'Damaged')).status, 400);
  assert.equal((await adjust(-3, 'Restock')).status, 400);
  assert.equal((await adjust(0, 'Restock')).status, 400);
  assert.equal((await adjust(-46, 'Manual Adjustment')).status, 409);
  assert.equal(await stockNow(), 45);
});

test('a purchase order adds stock once, on Received', async () => {
  const po = (await call('POST', '/api/purchase-orders', { productId: product._id, qty: 20, orderDate: day })).body;
  assert.match(po.poNumber, /^PO-/);
  assert.equal(po.unitCost, 40);
  const set = (status) => call('PATCH', `/api/purchase-orders/${po._id}/status`, { status });
  await set('In Transit');
  assert.equal(await stockNow(), 45);
  assert.deepEqual((await Promise.all([set('Received'), set('Received')])).map((r) => r.status).sort(), [200, 409]);
  assert.equal(await stockNow(), 65);
  assert.equal((await call('DELETE', `/api/purchase-orders/${po._id}`)).status, 409);
});

test('the movement log adds up to the current stock', async () => {
  const log = (await call('GET', '/api/inventory/movements?limit=200')).body.items;
  assert.equal(log.reduce((total, row) => total + row.qtyChange, 0), await stockNow());
  assert.equal(log[0].balanceAfter, await stockNow());
});

test('ads: metrics, high ACOS filter, pause', async () => {
  const body = { name: 'Camp', productId: product._id, impressions: 1000, clicks: 100, adSpend: 500, adSales: 1000, budgetType: 'Daily', budgetAmount: 500, date: day };
  const campaign = (await call('POST', '/api/ads', body)).body;
  assert.equal((await call('POST', '/api/ads', { ...body, clicks: 2000 })).status, 400);
  const list = (await call('GET', '/api/ads?highAcos=true')).body;
  assert.equal(list.items[0].acos, 50);
  assert.equal(list.items[0].acosFlag, 'Above break-even');
  assert.equal(list.items[0].budgetState, 'over');
  const highAcos = async () => (await call('GET', '/api/dashboard')).body.alerts.filter((alert) => alert.type === 'High ACOS').length;
  assert.equal(await highAcos(), 1);
  await call('PATCH', `/api/ads/${campaign._id}/status`, { status: 'Paused' });
  assert.equal(await highAcos(), 0);
});

test('profit totals match the dashboard, and the simulator saves nothing', async () => {
  const profit = (await call('GET', '/api/profit?range=30d')).body;
  const dashboard = (await call('GET', '/api/dashboard?range=30d')).body;
  assert.equal(profit.summary.netProfit, dashboard.summary.netProfit);
  // ORD-1 (10 units) + ORD-3 (2 units) at 100, cost 60, minus ads, refunds, fees; 5 sellable units recovered
  assert.equal(profit.summary.netProfit, 12 * 40 - 500 - (2 + 1 + 3 + 2) * 100 - 15 + 5 * 40);
  const before = await db.products.findById(product._id);
  const sim = (await call('POST', '/api/profit/simulate', { productId: product._id, sellingPrice: 150, units: 10 })).body;
  assert.equal(sim.scenario.monthlyProfit, 900);
  assert.deepEqual(await db.products.findById(product._id), before);
});

test('insights: refresh, done and dismiss', async () => {
  assert.equal((await call('POST', '/api/insights/refresh')).status, 200);
  await Promise.all([call('POST', '/api/insights/refresh'), call('POST', '/api/insights/refresh')]);
  const { items } = (await call('GET', '/api/insights')).body;
  assert.ok(items.length > 0);
  assert.equal(new Set(items.map((item) => item.key)).size, items.length);
  await call('PATCH', `/api/insights/${items[0]._id}`, { status: 'Done' });
  await call('POST', '/api/insights/refresh');
  const again = (await call('GET', '/api/insights')).body.items.find((item) => item.key === items[0].key);
  assert.equal(again.status, 'Done');
  assert.equal((await call('GET', '/api/insights/forecast')).body.forecast.length, 30);
});

test('products with history cannot be deleted, only archived', async () => {
  assert.equal((await call('DELETE', `/api/products/${product._id}`)).status, 409);
  assert.equal((await call('PATCH', `/api/products/${product._id}/status`, { status: 'Inactive' })).body.status, 'Inactive');
  assert.equal((await newOrder('ORD-9', 1)).status, 400);
  const unused = (await call('POST', '/api/products', { ...productBody, sku: 'TEMP' })).body;
  assert.equal((await call('DELETE', `/api/products/${unused._id}`)).status, 200);
  assert.equal(await db.stock_movements.count({ productId: unused._id }), 0);
});

test('unknown routes and broken JSON give clean errors', async () => {
  assert.equal((await call('GET', '/api/nope')).status, 404);
  const response = await fetch(`${base}/api/orders`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'The request is not valid JSON');
});

test('logout ends the session', async () => {
  const response = await call('POST', '/api/auth/logout');
  assert.match(response.headers.get('set-cookie'), /seller_session=;/);
});
