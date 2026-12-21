import { env } from '../config/env.js';
import { percent, round } from '../utils/math.js';
import { unitEconomics } from './profitEngine.js';

const budgetState = (used) => (used >= 100 ? 'over' : used >= 80 ? 'near' : 'ok');

/** Adds CTR, CPC, ACOS, ROAS, the ACOS verdict and budget use to a campaign. */
export function withAdMetrics(campaign, product) {
  const { impressions, clicks, adSpend, adSales, budgetAmount } = campaign;
  const breakEvenAcos = product ? unitEconomics(product).breakEvenAcos : 0;
  const acos = percent(adSpend, adSales);

  let acosFlag = 'OK';
  if (adSpend > 0 && adSales <= 0) acosFlag = 'No sales';
  else if (acos !== null && acos > breakEvenAcos) acosFlag = 'Above break-even';
  else if (acos !== null && acos > env.targetAcos) acosFlag = 'Above target';

  const budgetUsed = budgetAmount > 0 ? round((adSpend / budgetAmount) * 100, 1) : 0;
  return {
    ...campaign,
    title: product?.title ?? '',
    ctr: percent(clicks, impressions),
    cpc: clicks > 0 ? round(adSpend / clicks) : null,
    acos,
    roas: adSpend > 0 ? round(adSales / adSpend) : null,
    breakEvenAcos,
    acosFlag,
    highAcos: acosFlag !== 'OK',
    budgetUsed,
    budgetState: budgetState(budgetUsed),
  };
}
