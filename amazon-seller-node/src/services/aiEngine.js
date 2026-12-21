import { env } from '../config/env.js';
import { db } from '../store/index.js';
import { LOW_MARGIN, RETURN_HIGH, RETURN_WARN } from '../utils/constants.js';
import { DAY_MS, lastDays } from '../utils/dates.js';
import { groupBy, mean, round, stdDev } from '../utils/math.js';
import { withAdMetrics } from './adsService.js';
import { loadStoreData, withinRange } from './dataService.js';
import { buildForecast } from './forecastService.js';
import { pnlByProduct, unitEconomics } from './profitEngine.js';
import { returnRates } from './returnService.js';
import { inventoryRows } from './stockService.js';

/**
 * Offline "AI" engine: every card comes from a statistical rule over the store's
 * own data (averages, z-scores, trends, break-even points). No outside service.
 */

const inr = (value) => `₹${Math.round(value).toLocaleString('en-IN')}`;

function inventoryInsights(data, add) {
  for (const row of inventoryRows(data)) {
    const supplier = row.supplierName ? ` from ${row.supplierName.replace(/\.$/, '')}` : '';
    const order = row.suggestedQty
      ? `Order ${row.suggestedQty} units${supplier}.`
      : 'The incoming purchase order covers this. Track its delivery.';
    const pace = `It sells about ${row.avgDailySales} a day`;

    if (row.status === 'Out of Stock') {
      const daily = row.avgDailySales * data.productById.get(row.productId).sellingPrice;
      const message = daily > 0 ? `${pace}, so each empty day risks around ${inr(daily)} in sales.` : 'There are no units left to sell.';
      add('Inventory', 'High', 'out-of-stock', row, `${row.sku} is out of stock`, message, order);
    } else if (row.status === 'Low Stock') {
      const rest = row.daysLeft === null
        ? 'It had no sales in the last 30 days.'
        : `${pace}, which leaves ${row.daysLeft} days. The supplier needs ${row.leadTime}.`;
      add('Inventory', 'High', 'low-stock', row, `${row.sku} is below its reorder level`, `${row.stockQty} units left. ${rest}`, order);
    } else if (row.status === 'Reorder Soon') {
      const days = row.daysLeft === null ? '' : `, about ${row.daysLeft} days of sales`;
      add('Inventory', 'Medium', 'reorder-soon', row, `Plan a reorder for ${row.sku}`,
        `${row.stockQty} units left${days}. The supplier needs ${row.leadTime} days.`, order);
    } else if (row.status === 'Overstock') {
      add('Inventory', 'Low', 'overstock', row, `${row.sku} has ${row.daysLeft} days of stock`,
        `${inr(row.stockValue)} is tied up in ${row.stockQty} units.`,
        'Pause reorders and consider a coupon or bundle to clear the extra units.');
    } else if (row.avgDailySales === 0) {
      add('Inventory', 'Low', 'no-sales', row, `${row.sku} had no sales in 30 days`,
        `${row.stockQty} units worth ${inr(row.stockValue)} are not moving.`,
        'Check the listing, price and photos, or archive the product.');
    }
  }
}

function pricingInsights(data, add) {
  for (const product of data.products) {
    const unit = unitEconomics(product);
    if (!unit.price || unit.marginPercent >= LOW_MARGIN) continue;
    const item = { ...product, productId: product._id };
    if (unit.profit < 0) {
      add('Pricing', 'High', 'below-cost', item, `${product.sku} is priced below its cost`,
        `Each sale loses ${inr(-unit.profit)} before ads and returns.`,
        `Raise the price to at least ${inr(Math.ceil(unit.breakEvenPrice))} (break-even) or lower the unit cost.`);
    } else {
      // Suggest a small step (10% at most) towards the price that gives a 15% margin.
      const healthyPrice = Math.ceil(unit.totalCost / (1 - LOW_MARGIN / 100));
      const nextPrice = Math.min(healthyPrice, Math.floor(unit.price * 1.1));
      const raise = round(((nextPrice - unit.price) / unit.price) * 100, 1);
      add('Pricing', 'Medium', 'low-margin', item, `${product.sku} has a thin ${unit.marginPercent}% margin`,
        `It earns ${inr(unit.profit)} per unit before ads and returns. A ${LOW_MARGIN}% margin needs a price near ${inr(healthyPrice)}.`,
        `Try ${inr(nextPrice)} (+${raise}%) and watch sales for two weeks.`);
    }
  }
}

function adInsights(data, add) {
  for (const campaign of data.campaigns) {
    if (campaign.status !== 'Active') continue;
    const row = withAdMetrics(campaign, data.productById.get(campaign.productId));
    const item = { ...row, keyId: row._id };
    if (row.acosFlag === 'No sales') {
      add('Ads', 'High', 'ad-no-sales', item, `"${row.name}" has spend but no sales`,
        `${inr(row.adSpend)} spent on ${row.clicks} clicks with nothing sold.`,
        'Pause it, then review the keywords and the listing before restarting.');
    } else if (row.acosFlag === 'Above break-even') {
      const cut = Math.min(Math.round((1 - row.breakEvenAcos / row.acos) * 100), 90);
      add('Ads', 'High', 'ad-loss', item, `"${row.name}" loses money on each ad sale`,
        `ACOS is ${row.acos}%, but ${row.sku} only breaks even at ${row.breakEvenAcos}%.`,
        `Pause it, or cut bids by about ${cut}%.`);
    } else if (row.acosFlag === 'Above target') {
      add('Ads', 'Medium', 'ad-high-acos', item, `"${row.name}" is above your ACOS target`,
        `ACOS is ${row.acos}% against a ${env.targetAcos}% target. It is still under break-even (${row.breakEvenAcos}%).`,
        'Reduce bids on the weakest keywords.');
    } else if (row.acos !== null && row.acos <= row.breakEvenAcos * 0.6 && row.budgetUsed >= 70) {
      add('Ads', 'Medium', 'ad-scale', item, `"${row.name}" has room to grow`,
        `ACOS is ${row.acos}%, well under the ${row.breakEvenAcos}% break-even, and ${row.budgetUsed}% of the budget is used.`,
        'Raise the budget by 20% and check ACOS again next week.');
    }
  }
}

/**
 * Compares each SKU with the average of the other SKUs. An anomaly is a rate
 * above 5% that is 1.5 standard deviations above that average, or double it.
 */
export function returnAnomalies(rates, minSold = 10) {
  const usable = rates.filter((row) => row.sold >= minSold);
  if (usable.length < 2) return [];
  return usable
    .map((row) => {
      const others = usable.filter((other) => other !== row).map((other) => other.rate);
      const average = mean(others);
      const deviation = stdDev(others);
      return {
        ...row,
        storeAverage: round(average, 1),
        zScore: deviation > 0 ? round((row.rate - average) / deviation, 1) : null,
      };
    })
    .filter((row) => row.rate > RETURN_WARN && (row.zScore >= 1.5 || row.rate >= row.storeAverage * 2));
}

const RETURN_ADVICE = {
  'Defective / Not working': 'Inspect the current batch and raise it with the supplier.',
  'Damaged in transit': 'Improve the packaging before the next shipment.',
  'Wrong item sent': 'Check labels and the packing step.',
  'Not as described': 'Correct the photos, title and bullet points.',
  'Size / Fit issue': 'Add a size chart and fit notes to the listing.',
};

function returnInsights(data, add) {
  for (const row of returnAnomalies(returnRates(withinRange(data, lastDays(90))))) {
    add('Returns', row.rate > RETURN_HIGH ? 'High' : 'Medium', 'return-anomaly', row,
      `${row.sku} returns are unusually high`,
      `${row.rate}% came back in 90 days (${row.returned} of ${row.sold}). Other products average ${row.storeAverage}%. The top reason is "${row.topReason}".`,
      RETURN_ADVICE[row.topReason] ?? 'Read recent return comments to find a common cause.');
  }
}

function profitInsights(data, add) {
  const rows = pnlByProduct(withinRange(data, lastDays(30)));
  for (const row of rows.filter((item) => item.netProfit < 0)) {
    const [biggest] = [
      { name: 'refunds and return fees', amount: row.refunds + row.returnFees },
      { name: 'ad spend', amount: row.adSpend },
      { name: 'Amazon and shipping fees', amount: row.totalFees },
      { name: 'product cost', amount: row.cogs },
    ].sort((a, b) => b.amount - a.amount);
    add('Profit', 'High', 'loss-maker', row, `${row.sku} lost ${inr(-row.netProfit)} in 30 days`,
      `It brought in ${inr(row.grossRevenue)}, but costs were higher. The biggest was ${biggest.name} at ${inr(biggest.amount)}.`,
      'Test a new price in the simulator, and reduce ads until it earns money.');
  }
  const earners = rows.filter((row) => row.netProfit > 0).sort((a, b) => b.netProfit - a.netProfit);
  if (earners.length > 1) {
    const best = earners[0];
    add('Profit', 'Low', 'top-earner', best, `${best.sku} is your top earner`,
      `It made ${inr(best.netProfit)} in 30 days at a ${best.marginPercent}% margin.`,
      'Keep it in stock and give it priority in your ad budget.');
  }
}

function forecastInsights(data, add) {
  const store = buildForecast(data.orders);
  if (store.enoughData) {
    const { units, revenue, changePercent } = store.next30;
    const falling = changePercent !== null && changePercent <= -15;
    const change = changePercent === null
      ? ''
      : ` That is ${Math.abs(changePercent)}% ${changePercent < 0 ? 'below' : 'above'} the last 30 days.`;
    add('Forecast', falling ? 'High' : 'Low', 'store-demand', { sku: '' },
      `About ${units} units expected in the next 30 days`,
      `Expected revenue is around ${inr(revenue)}, with ${store.next7.units} units in the next 7 days.${change}`,
      'Use this as a guide when placing purchase orders.');
  }

  const ordersBy = groupBy(data.orders, (order) => order.productId);
  for (const row of inventoryRows(data)) {
    const forecast = buildForecast(ordersBy.get(row.productId) ?? []);
    if (!forecast.enoughData) continue;
    const { units, changePercent, previousUnits } = forecast.next30;
    const available = row.stockQty + row.incoming;
    // Out-of-stock and low-stock items already have an inventory card.
    if (units > available && ['In Stock', 'Reorder Soon'].includes(row.status)) {
      add('Forecast', 'Medium', 'demand-gap', row, `${row.sku} may run out within 30 days`,
        `Expected demand is ${units} units, but only ${available} are in stock or on the way.`,
        `Order at least ${units - available} more units.`);
    } else if (changePercent !== null && Math.abs(changePercent) >= 20 && previousUnits >= 15) {
      const rising = changePercent > 0;
      add('Forecast', rising ? 'Low' : 'Medium', 'demand-trend', row, `${row.sku} demand is ${rising ? 'rising' : 'falling'}`,
        `The forecast is ${units} units for the next 30 days, against ${previousUnits} in the last 30.`,
        rising ? 'Increase the next purchase order.' : 'Check price, reviews and competitors, and order less next time.');
    }
  }
}

/** Runs every rule and returns the insight documents. Does not touch the database. */
export function analyze(allData) {
  const isActive = (productId) => allData.productById.get(productId)?.status === 'Active';
  const data = {
    ...allData,
    products: allData.products.filter((product) => product.status === 'Active'),
    campaigns: allData.campaigns.filter((campaign) => isActive(campaign.productId)),
  };
  const generatedAt = new Date();
  const insights = [];
  const add = (category, priority, rule, item, title, message, action) =>
    insights.push({
      key: `${rule}:${item.keyId || item.sku || 'store'}`,
      category,
      priority,
      title,
      message,
      action,
      sku: item.sku,
      productId: item.productId ?? null,
      generatedAt,
    });

  inventoryInsights(data, add);
  pricingInsights(data, add);
  adInsights(data, add);
  returnInsights(data, add);
  profitInsights(data, add);
  forecastInsights(data, add);
  return insights;
}

/**
 * Future upgrade point: with env.llmApiKey set, a cloud model could reword or
 * extend these insights here. Today it returns them unchanged.
 */
const enhanceWithLlm = async (insights) => insights;

// A finished card stays away for a while, then returns if the problem is still there.
const HIDE_DAYS = { Done: 7, Dismissed: 30 };
const isHidden = (row) =>
  row.status !== 'Active' && Date.now() - new Date(row.statusChangedAt).getTime() < HIDE_DAYS[row.status] * DAY_MS;

let running = null;

/** Re-analyses the store and saves the result, respecting Done and Dismissed cards. */
export function refreshInsights() {
  // Two clicks at once share one run, so cards are never written twice.
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run() {
  const found = await enhanceWithLlm(analyze(await loadStoreData()));
  const existing = await db.ai_insights.find();
  const hidden = new Set(existing.filter(isHidden).map((row) => row.key));
  const fresh = found.filter((insight) => !hidden.has(insight.key));
  const outdated = existing.filter((row) => !hidden.has(row.key)).map((row) => row.key);
  await db.ai_insights.deleteMany({ key: { $in: outdated } });
  if (fresh.length) await db.ai_insights.insertMany(fresh);
  return { active: fresh.length, hidden: hidden.size };
}
