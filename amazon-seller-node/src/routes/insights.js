import { Router } from 'express';
import { refreshInsights } from '../services/aiEngine.js';
import { buildForecast } from '../services/forecastService.js';
import { db } from '../store/index.js';
import { notFound } from '../utils/ApiError.js';
import { INSIGHT_STATUS, PRIORITIES } from '../utils/constants.js';
import { queryText, validate } from '../utils/validate.js';

const router = Router();

router.get('/', async (_req, res) => {
  const items = await db.ai_insights.find();
  items.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.key.localeCompare(b.key));
  const latest = items.reduce((max, item) => (max && max > item.generatedAt ? max : item.generatedAt), null);
  res.json({ items, generatedAt: latest });
});

router.post('/refresh', async (_req, res) => {
  res.json(await refreshInsights());
});

router.patch('/:id', async (req, res) => {
  const { status } = validate(req.body, { status: { type: 'enum', label: 'Status', values: INSIGHT_STATUS, required: true } });
  const insight = await db.ai_insights.findById(req.params.id);
  if (!insight) throw notFound('Insight');
  res.json(await db.ai_insights.updateOne({ _id: insight._id }, { set: { status, statusChangedAt: new Date() } }));
});

router.get('/forecast', async (req, res) => {
  const productId = queryText(req.query.productId);
  if (productId && !(await db.products.findById(productId))) throw notFound('Product');
  res.json(buildForecast(await db.orders.find(productId ? { productId } : {})));
});

export default router;
