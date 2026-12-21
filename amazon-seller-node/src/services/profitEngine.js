import { groupBy, percent, round, sum } from '../utils/math.js';
import { LOW_MARGIN } from '../utils/constants.js';

/**
 * Profit formulas. Everything here is a pure function of its inputs, so the
 * dashboard, P&L page, simulator, alerts and insights all agree.
 *
 * Prices are GST-inclusive, as listed on Amazon.in. With gst = 'exclude' the
 * tax part is removed from revenue, because it is owed to the government.
 */

export const COST_FIELDS = ['cogs', 'referralFee', 'shippingFee', 'packagingFee', 'closingFee', 'gstPercent'];

/** The per-unit costs copied onto an order when it is placed. */
export const costSnapshot = (product) =>
  Object.fromEntries(COST_FIELDS.map((field) => [field, product[field] || 0]));

/** GST contained in a GST-inclusive amount: 118 at 18% → 18. */
export const gstInside = (amount, gstPercent) => (amount * gstPercent) / (100 + gstPercent);

/** Profit on a single unit, before ads and returns. */
export function unitEconomics(item, { gst = 'include' } = {}) {
  const price = item.sellingPrice || 0;
  const gstPercent = item.gstPercent || 0;
  const fees =
    (item.referralFee || 0) + (item.shippingFee || 0) + (item.packagingFee || 0) + (item.closingFee || 0);
  const totalCost = (item.cogs || 0) + fees;
  const gstAmount = gst === 'exclude' ? gstInside(price, gstPercent) : 0;
  const netRevenue = price - gstAmount;
  const profit = netRevenue - totalCost;
  return {
    price: round(price),
    gstAmount: round(gstAmount),
    netRevenue: round(netRevenue),
    cogs: round(item.cogs || 0),
    fees: round(fees),
    totalCost: round(totalCost),
    profit: round(profit),
    marginPercent: percent(profit, netRevenue),
    roiPercent: percent(profit, item.cogs || 0),
    // The price at which this unit earns exactly zero.
    breakEvenPrice: round(gst === 'exclude' ? totalCost * (1 + gstPercent / 100) : totalCost),
    // The largest share of the price that can go to ads before the sale loses money.
    breakEvenAcos: price > 0 ? Math.max(round((profit / price) * 100), 0) : 0,
  };
}

/** Full profit and loss for any set of orders, returns and campaigns. */
export function computePnl({ orders, returns, campaigns, gst = 'include' }) {
  const sales = orders.filter((order) => order.status !== 'Cancelled');
  const perUnit = (field) => sum(sales, (order) => order.qty * (order.unitCosts?.[field] || 0));

  const grossRevenue = sum(sales, (order) => order.qty * order.unitPrice);
  const refunds = sum(returns, (item) => item.refundAmount);
  const gstAmount =
    gst === 'exclude'
      ? sum(sales, (order) => gstInside(order.qty * order.unitPrice, order.unitCosts?.gstPercent || 0)) -
        sum(returns, (item) => gstInside(item.refundAmount, item.gstPercent || 0))
      : 0;

  // A sellable return goes back on the shelf, so its cost is recovered.
  // Unsellable units are a loss. "Needs Check" units count as a cost until decided.
  const costOf = (condition) =>
    sum(returns, (item) => (item.condition === condition ? item.qty * (item.unitCogs || 0) : 0));
  const cogsSold = perUnit('cogs');
  const cogsRecovered = costOf('Sellable');
  const cogs = cogsSold - cogsRecovered;

  const referralFees = perUnit('referralFee');
  const shippingFees = perUnit('shippingFee');
  const otherFees = perUnit('packagingFee') + perUnit('closingFee');
  const adSpend = sum(campaigns, (campaign) => campaign.adSpend);
  const adSales = sum(campaigns, (campaign) => campaign.adSales);
  const returnFees = sum(returns, (item) => item.returnFee);

  const netRevenue = grossRevenue - gstAmount;
  const totalCosts = cogs + referralFees + shippingFees + otherFees + adSpend + refunds + returnFees;
  const netProfit = netRevenue - totalCosts;
  const unitsSold = sum(sales, (order) => order.qty);
  const unitsReturned = sum(returns, (item) => item.qty);

  return {
    orderCount: sales.length,
    unitsSold,
    unitsReturned,
    returnRate: percent(unitsReturned, unitsSold),
    grossRevenue: round(grossRevenue),
    gstAmount: round(gstAmount),
    netRevenue: round(netRevenue),
    cogsSold: round(cogsSold),
    cogsRecovered: round(cogsRecovered),
    cogsLostToReturns: round(costOf('Unsellable')),
    cogsHeld: round(costOf('Needs Check')),
    cogs: round(cogs),
    referralFees: round(referralFees),
    shippingFees: round(shippingFees),
    otherFees: round(otherFees),
    totalFees: round(referralFees + shippingFees + otherFees),
    adSpend: round(adSpend),
    adSales: round(adSales),
    acos: percent(adSpend, adSales),
    refunds: round(refunds),
    returnFees: round(returnFees),
    totalCosts: round(totalCosts),
    netProfit: round(netProfit),
    marginPercent: percent(netProfit, netRevenue),
    roiPercent: percent(netProfit, cogs),
  };
}

export const profitFlag = (pnl) => {
  if (pnl.netProfit < 0) return 'Loss';
  if (pnl.grossRevenue > 0 && pnl.marginPercent !== null && pnl.marginPercent < LOW_MARGIN) return 'Low margin';
  return pnl.grossRevenue > 0 ? 'Healthy' : 'No sales';
};

/** One P&L row per product, using the same formula as the store total. */
export function pnlByProduct({ products, orders, returns, campaigns, gst = 'include' }) {
  const ordersOf = groupBy(orders, (row) => row.productId);
  const returnsOf = groupBy(returns, (row) => row.productId);
  const campaignsOf = groupBy(campaigns, (row) => row.productId);
  return products.map((product) => {
    const pnl = computePnl({
      orders: ordersOf.get(product._id) ?? [],
      returns: returnsOf.get(product._id) ?? [],
      campaigns: campaignsOf.get(product._id) ?? [],
      gst,
    });
    const unit = unitEconomics(product, { gst });
    return {
      productId: product._id,
      sku: product.sku,
      title: product.title,
      category: product.category,
      status: product.status,
      ...pnl,
      profitPerUnit: pnl.unitsSold ? round(pnl.netProfit / pnl.unitsSold) : null,
      breakEvenPrice: unit.breakEvenPrice,
      breakEvenAcos: unit.breakEvenAcos,
      flag: profitFlag(pnl),
    };
  });
}

/** What-if: the same product with some values replaced. Nothing is saved. */
export function simulate(product, changes, { units, adSpendPerUnit = 0, returnRate = 0, gst }) {
  const project = (item, ads, returnsPercent) => {
    const unit = unitEconomics(item, { gst });
    // Each returned unit gives back the revenue; the item is assumed resellable.
    const returnCost = (returnsPercent / 100) * (unit.netRevenue - unit.cogs);
    const profit = unit.profit - ads - returnCost;
    return {
      ...unit,
      adSpendPerUnit: round(ads),
      returnCostPerUnit: round(returnCost),
      profitPerUnit: round(profit),
      netMarginPercent: percent(profit, unit.netRevenue),
      monthlyRevenue: round(unit.netRevenue * units),
      monthlyProfit: round(profit * units),
    };
  };
  return {
    units,
    current: project(product, 0, 0),
    scenario: project({ ...product, ...changes }, adSpendPerUnit, returnRate),
  };
}
