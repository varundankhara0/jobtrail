import { inRange, lastDays } from '../utils/dates.js';
import { withAdMetrics } from './adsService.js';
import { withinRange } from './dataService.js';
import { pnlByProduct } from './profitEngine.js';
import { returnRates } from './returnService.js';
import { inventoryRows } from './stockService.js';

const SEVERITY_ORDER = { High: 0, Medium: 1 };
const money = (value) => `₹${Math.abs(Math.round(value)).toLocaleString('en-IN')}`;

/**
 * Live problems, worked out from the current data on every request.
 * Stock uses today's level, returns the last 90 days, profit the last 30 days.
 */
export function buildAlerts(data) {
  const active = { ...data, products: data.products.filter((product) => product.status === 'Active') };
  const alerts = [];
  const add = (severity, type, item, detail, page) =>
    alerts.push({ severity, type, sku: item.sku, title: item.title, detail, page });

  for (const row of inventoryRows(active)) {
    const suggestion = row.suggestedQty ? ` Suggested restock: ${row.suggestedQty}.` : '';
    const incoming = row.incoming ? ` ${row.incoming} on the way.` : '';
    if (row.status === 'Out of Stock') {
      add('High', 'Out of Stock', row, `No units left.${incoming}${suggestion}`, 'inventory');
    } else if (row.status === 'Low Stock') {
      const detail = `${row.stockQty} left, reorder level is ${row.reorderLevel}.${incoming}${suggestion}`;
      add('High', 'Low Stock', row, detail, 'inventory');
    } else if (row.status === 'Reorder Soon') {
      const days = row.daysLeft === null ? '' : `, about ${row.daysLeft} days`;
      add('Medium', 'Reorder Soon', row, `${row.stockQty} left${days}.${incoming}${suggestion}`, 'inventory');
    }
  }

  for (const row of returnRates(withinRange(active, lastDays(90)))) {
    if (row.level === 'Normal') continue;
    const reason = row.topReason ? ` Top reason: ${row.topReason}.` : '';
    const detail = `${row.rate}% returned (${row.returned} of ${row.sold}).${reason}`;
    if (row.level === 'High') add('High', 'High Returns', row, detail, 'returns');
    else add('Medium', 'Returns Watch', row, detail, 'returns');
  }

  for (const campaign of data.campaigns) {
    if (campaign.status !== 'Active') continue;
    const row = withAdMetrics(campaign, data.productById.get(campaign.productId));
    const item = { sku: row.sku, title: row.name };
    if (row.acosFlag === 'No sales') {
      add('High', 'High ACOS', item, `${money(row.adSpend)} spent with no ad sales.`, 'ads');
    } else if (row.acosFlag === 'Above break-even') {
      add('High', 'High ACOS', item, `ACOS ${row.acos}% is above break-even ${row.breakEvenAcos}%.`, 'ads');
    } else if (row.acosFlag === 'Above target') {
      add('Medium', 'High ACOS', item, `ACOS ${row.acos}% is above your target.`, 'ads');
    }
    if (row.budgetState !== 'ok' && inRange(row.date, lastDays(30))) {
      add('Medium', 'Ad Budget', item, `${row.budgetUsed}% of the ${row.budgetType.toLowerCase()} budget used.`, 'ads');
    }
  }

  for (const row of pnlByProduct(withinRange(active, lastDays(30)))) {
    if (row.flag === 'Loss') {
      add('High', 'Loss-Maker', row, `Lost ${money(row.netProfit)} in the last 30 days.`, 'profit');
    } else if (row.flag === 'Low margin') {
      add('Medium', 'Low Margin', row, `Margin is ${row.marginPercent}% over the last 30 days.`, 'profit');
    }
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
