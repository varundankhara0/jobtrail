import { Router } from 'express';
import { env } from '../config/env.js';
import { withAdMetrics } from '../services/adsService.js';
import { db } from '../store/index.js';
import { badRequest, notFound } from '../utils/ApiError.js';
import { BUDGET_TYPES, CAMPAIGN_STATUS } from '../utils/constants.js';
import { inRange, parseRange } from '../utils/dates.js';
import { matchesOption, matchesText, sortRows } from '../utils/list.js';
import { indexBy, percent, round, sum } from '../utils/math.js';
import { validate } from '../utils/validate.js';

const router = Router();

const rules = {
  name: { type: 'string', label: 'Campaign name', required: true, max: 120 },
  productId: { type: 'string', label: 'Product', required: true },
  impressions: { type: 'integer', label: 'Impressions', required: true, min: 0 },
  clicks: { type: 'integer', label: 'Clicks', required: true, min: 0 },
  adSpend: { type: 'number', label: 'Ad spend', required: true, min: 0 },
  adSales: { type: 'number', label: 'Ad sales', required: true, min: 0 },
  budgetType: { type: 'enum', label: 'Budget type', values: BUDGET_TYPES, required: true },
  budgetAmount: { type: 'number', label: 'Budget amount', required: true, min: 1 },
  status: { type: 'enum', label: 'Status', values: CAMPAIGN_STATUS, default: 'Active' },
  date: { type: 'date', label: 'Date', required: true, notFuture: true },
};

const sorters = {
  date: (row) => new Date(row.date).getTime(),
  name: (row) => row.name,
  spend: (row) => row.adSpend,
  sales: (row) => row.adSales,
  acos: (row) => row.acos,
  roas: (row) => row.roas,
  ctr: (row) => row.ctr,
  cpc: (row) => row.cpc,
};

async function readCampaign(body) {
  const data = validate(body, rules);
  if (data.clicks > data.impressions) {
    throw badRequest('Clicks cannot be more than impressions', { clicks: 'Cannot be more than impressions' });
  }
  const product = await db.products.findById(data.productId);
  if (!product) throw badRequest('Choose a product', { productId: 'Choose a product' });
  return { ...data, sku: product.sku };
}

router.get('/', async (req, res) => {
  const { search, status, highAcos, range = 'all' } = req.query;
  const [campaigns, products] = await Promise.all([db.ad_campaigns.find(), db.products.find()]);
  const productById = indexBy(products, (product) => product._id);
  const period = parseRange(range);
  const rows = campaigns
    .map((campaign) => withAdMetrics(campaign, productById.get(campaign.productId)))
    .filter(
      (row) =>
        inRange(row.date, { start: period.start }) &&
        matchesText(search, row.name, row.sku, row.title) &&
        matchesOption(status, row.status) &&
        (highAcos !== 'true' || row.highAcos)
    );
  const total = (field) => sum(rows, (row) => row[field]);
  res.json({
    items: sortRows(rows, req.query, sorters, { sort: 'date', dir: 'desc' }),
    total: campaigns.length,
    targetAcos: env.targetAcos,
    summary: {
      spend: round(total('adSpend')),
      sales: round(total('adSales')),
      acos: percent(total('adSpend'), total('adSales')),
      roas: total('adSpend') > 0 ? round(total('adSales') / total('adSpend')) : null,
      ctr: percent(total('clicks'), total('impressions')),
      cpc: total('clicks') > 0 ? round(total('adSpend') / total('clicks')) : null,
    },
  });
});

router.post('/', async (req, res) => {
  res.status(201).json(await db.ad_campaigns.create(await readCampaign(req.body)));
});

async function change(req, set) {
  const saved = await db.ad_campaigns.updateOne({ _id: await existingId(req) }, { set });
  if (!saved) throw notFound('Campaign');
  return saved;
}

async function existingId(req) {
  const campaign = await db.ad_campaigns.findById(req.params.id);
  if (!campaign) throw notFound('Campaign');
  return campaign._id;
}

router.put('/:id', async (req, res) => {
  res.json(await change(req, await readCampaign(req.body)));
});

router.patch('/:id/status', async (req, res) => {
  res.json(await change(req, validate(req.body, { status: { ...rules.status, required: true } })));
});

router.delete('/:id', async (req, res) => {
  await db.ad_campaigns.deleteMany({ _id: await existingId(req) });
  res.json({ ok: true });
});

export default router;
