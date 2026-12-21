import './setup.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computePnl, pnlByProduct, simulate, unitEconomics } from '../src/services/profitEngine.js';

const product = {
  _id: 'p1', sku: 'A', title: 'A', category: 'C', status: 'Active',
  sellingPrice: 118, cogs: 40, referralFee: 10, shippingFee: 8, packagingFee: 2, closingFee: 0, gstPercent: 18,
};
const unitCosts = { cogs: 40, referralFee: 10, shippingFee: 8, packagingFee: 2, closingFee: 0, gstPercent: 18 };
const order = (qty, status = 'Delivered') => ({ productId: 'p1', qty, unitPrice: 118, status, unitCosts });
const returned = (condition) => ({
  productId: 'p1', qty: 1, refundAmount: 118, returnFee: 5, condition, unitCogs: 40, gstPercent: 18,
});

test('unit economics: profit, margin, break-even price and ACOS', () => {
  const unit = unitEconomics(product);
  assert.equal(unit.totalCost, 60);
  assert.equal(unit.profit, 58);
  assert.equal(unit.breakEvenPrice, 60);
  assert.equal(unit.breakEvenAcos, 49.15);
});

test('selling at the break-even price earns zero, with and without GST', () => {
  for (const gst of ['include', 'exclude']) {
    const { breakEvenPrice } = unitEconomics(product, { gst });
    assert.ok(Math.abs(unitEconomics({ ...product, sellingPrice: breakEvenPrice }, { gst }).profit) < 0.01, gst);
  }
});

test('P&L follows the formula and ignores cancelled orders', () => {
  const pnl = computePnl({ orders: [order(10), order(5, 'Cancelled')], returns: [], campaigns: [{ adSpend: 100, adSales: 400 }] });
  assert.equal(pnl.grossRevenue, 1180);
  assert.equal(pnl.unitsSold, 10);
  assert.equal(pnl.netProfit, 1180 - (400 + 100 + 80 + 20 + 100));
  assert.equal(pnl.acos, 25);
});

test('sellable returns recover the product cost, unsellable and unchecked ones do not', () => {
  const profit = (condition) => computePnl({ orders: [order(2)], returns: [returned(condition)], campaigns: [] }).netProfit;
  const before = 236 - 120;
  assert.equal(profit('Sellable'), before - 118 - 5 + 40);
  assert.equal(profit('Unsellable'), before - 118 - 5);
  assert.equal(profit('Needs Check'), before - 118 - 5);
});

test('excluding GST removes tax from sales and gives it back on refunds', () => {
  const pnl = computePnl({ orders: [order(2)], returns: [returned('Unsellable')], campaigns: [], gst: 'exclude' });
  assert.equal(pnl.gstAmount, 18);
  assert.equal(pnl.netRevenue, 218);
});

test('product rows add up to the store total', () => {
  const data = {
    products: [product, { ...product, _id: 'p2', sku: 'B' }],
    orders: [order(3), { ...order(4), productId: 'p2' }],
    returns: [returned('Sellable')],
    campaigns: [{ productId: 'p2', adSpend: 50, adSales: 90 }],
  };
  const total = pnlByProduct(data).reduce((sum, row) => sum + row.netProfit, 0);
  assert.equal(total, computePnl(data).netProfit);
});

test('no sales gives empty ratios instead of NaN', () => {
  const pnl = computePnl({ orders: [], returns: [], campaigns: [] });
  assert.equal(pnl.netProfit, 0);
  assert.equal(pnl.marginPercent, null);
  assert.equal(pnl.acos, null);
});

test('simulator changes the scenario only', () => {
  const result = simulate(product, { sellingPrice: 128 }, { units: 10, adSpendPerUnit: 3 });
  assert.equal(result.current.profitPerUnit, 58);
  assert.equal(result.scenario.profitPerUnit, 65);
  assert.equal(result.scenario.monthlyProfit, 650);
  assert.equal(product.sellingPrice, 118);
});
