import './setup.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withAdMetrics } from '../src/services/adsService.js';
import { returnAnomalies } from '../src/services/aiEngine.js';
import { forecastSeries, linearTrend } from '../src/services/forecastService.js';
import { stockMetrics } from '../src/services/stockService.js';
import { dayKey, parseRange } from '../src/utils/dates.js';
import { validate } from '../src/utils/validate.js';

const stock = (values, sold30 = 0, incoming = 0) =>
  stockMetrics({ cogs: 10, reorderLevel: 20, leadTimeDays: 7, ...values }, sold30, incoming);

test('stock status badges', () => {
  assert.equal(stock({ stockQty: 0 }).status, 'Out of Stock');
  assert.equal(stock({ stockQty: 20 }).status, 'Low Stock');
  assert.equal(stock({ stockQty: 24 }).status, 'Reorder Soon');
  assert.equal(stock({ stockQty: 60 }, 150).status, 'Reorder Soon'); // 12 days left
  assert.equal(stock({ stockQty: 60 }, 60).status, 'In Stock'); // 30 days left
  assert.equal(stock({ stockQty: 200 }, 60).status, 'Overstock'); // 100 days left
});

test('restock quantity covers lead time + 30 days and counts incoming units', () => {
  assert.equal(stock({ stockQty: 10 }, 60).suggestedQty, 74 + 20 - 10);
  assert.equal(stock({ stockQty: 10 }, 60, 80).suggestedQty, 4);
  assert.equal(stock({ stockQty: 10 }, 60, 500).suggestedQty, 0);
});

test('linear trend and forecast', () => {
  assert.deepEqual(linearTrend([1, 2, 3, 4]), { slope: 1, intercept: 1 });
  const flat = forecastSeries(Array(30).fill(5), 7);
  assert.ok(flat.every((day) => day.units === 5 && day.low === 5 && day.high === 5));
  assert.ok(forecastSeries([9, 6, 3, 1, 0, 0, 0], 30).every((day) => day.units >= 0 && day.low >= 0));
  assert.equal(forecastSeries([], 3)[0].units, 0);
});

test('return anomaly flags the outlier only', () => {
  const row = (sku, rate) => ({ sku, rate, sold: 50 });
  const found = returnAnomalies([row('A', 2), row('B', 3), row('C', 2.5), row('D', 14)]);
  assert.deepEqual(found.map((item) => item.sku), ['D']);
  assert.deepEqual(returnAnomalies([{ sku: 'A', rate: 50, sold: 2 }, row('B', 1)]), []);
});

test('ad metrics and flags', () => {
  const product = { sellingPrice: 100, cogs: 40, referralFee: 10, shippingFee: 10 }; // break-even 40%
  const ad = (adSpend, adSales) =>
    withAdMetrics({ impressions: 1000, clicks: 50, adSpend, adSales, budgetAmount: 100 }, product);
  assert.equal(ad(20, 100).ctr, 5);
  assert.equal(ad(20, 100).cpc, 0.4);
  assert.equal(ad(20, 100).roas, 5);
  assert.equal(ad(20, 100).acosFlag, 'OK');
  assert.equal(ad(35, 100).acosFlag, 'Above target');
  assert.equal(ad(45, 100).acosFlag, 'Above break-even');
  assert.equal(ad(45, 0).acosFlag, 'No sales');
  assert.equal(ad(85, 500).budgetState, 'near');
  assert.equal(ad(100, 500).budgetState, 'over');
});

test('date ranges include today', () => {
  const { start, end } = parseRange('7d');
  assert.equal((end - start) / 86_400_000, 6);
  assert.equal(parseRange('nonsense').start, null);
  assert.match(dayKey(end), /^\d{4}-\d{2}-\d{2}$/);
});

test('validation drops unknown fields and reports each problem', () => {
  const rules = {
    qty: { type: 'integer', label: 'Qty', required: true, min: 1 },
    day: { type: 'date', label: 'Day' },
    link: { type: 'url', label: 'Link' },
  };
  assert.deepEqual(validate({ qty: '3', admin: true }, rules), { qty: 3 });
  assert.throws(
    () => validate({ qty: 1.5, day: '2025-02-30', link: 'javascript:alert(1)' }, rules),
    (error) => error.status === 400 && Object.keys(error.fields).length === 3
  );
});
