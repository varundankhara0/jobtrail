import { Router } from 'express';
import { buildAlerts } from '../services/alertService.js';
import { loadStoreData, withinRange } from '../services/dataService.js';
import { computePnl, pnlByProduct } from '../services/profitEngine.js';
import { addDays, dayKey, daysBetween, parseRange } from '../utils/dates.js';
import { groupBy, round, sum } from '../utils/math.js';

const router = Router();

/** Daily points, or weekly / monthly ones when the period is long. */
function salesTrend(orders, range) {
  const sales = orders.filter((order) => order.status !== 'Cancelled');
  if (!sales.length) return { step: 1, points: [] };
  const first = sales.reduce((min, order) => (order.orderDate < min ? order.orderDate : min), sales[0].orderDate);
  const start = range.start ?? first;
  const totalDays = daysBetween(start, range.end) + 1;
  const step = totalDays <= 120 ? 1 : totalDays <= 730 ? 7 : 30;
  const buckets = groupBy(sales, (order) => Math.max(Math.floor(daysBetween(start, order.orderDate) / step), 0));
  const points = Array.from({ length: Math.ceil(totalDays / step) }, (_, index) => {
    const rows = buckets.get(index) ?? [];
    return {
      day: dayKey(addDays(start, index * step)),
      revenue: round(sum(rows, (order) => order.qty * order.unitPrice)),
      units: sum(rows, (order) => order.qty),
    };
  });
  return { step, points };
}

function categoryPerformance(data) {
  return [...groupBy(pnlByProduct(data), (row) => row.category)]
    .map(([category, rows]) => ({
      category,
      revenue: round(sum(rows, (row) => row.grossRevenue)),
      units: sum(rows, (row) => row.unitsSold),
      netProfit: round(sum(rows, (row) => row.netProfit)),
    }))
    .filter((row) => row.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue);
}

router.get('/', async (req, res) => {
  const range = parseRange(req.query.range);
  const all = await loadStoreData();
  const data = withinRange(all, range);
  res.json({
    range: range.range,
    hasData: all.products.length > 0,
    summary: computePnl(data),
    trend: salesTrend(data.orders, range),
    categories: categoryPerformance(data),
    alerts: buildAlerts(all),
  });
});

export default router;
