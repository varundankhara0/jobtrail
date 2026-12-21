import { Router } from 'express';
import { loadStoreData, withinRange } from '../services/dataService.js';
import { computePnl, pnlByProduct, simulate } from '../services/profitEngine.js';
import { db } from '../store/index.js';
import { badRequest } from '../utils/ApiError.js';
import { parseRange } from '../utils/dates.js';
import { validate } from '../utils/validate.js';

const router = Router();
const readGst = (value) => (value === 'exclude' ? 'exclude' : 'include');

router.get('/', async (req, res) => {
  const gst = readGst(req.query.gst);
  const range = parseRange(req.query.range);
  const data = withinRange(await loadStoreData(), range);
  // Inactive products stay in the table while they still have activity in the period.
  const items = pnlByProduct({ ...data, gst }).filter(
    (row) => row.status === 'Active' || row.orderCount || row.unitsReturned || row.adSpend
  );
  res.json({ range: range.range, gst, summary: computePnl({ ...data, gst }), items });
});

const amount = (label, max) => ({ type: 'number', label, min: 0, max });
const simulateRules = {
  productId: { type: 'string', label: 'Product', required: true },
  sellingPrice: { ...amount('Selling price'), min: 1 },
  cogs: amount('COGS'),
  referralFee: amount('Referral fee'),
  shippingFee: amount('Shipping fee'),
  packagingFee: amount('Packaging fee'),
  closingFee: amount('Closing fee'),
  gstPercent: amount('GST %', 100),
  adSpendPerUnit: { ...amount('Ad spend per unit'), default: 0 },
  returnRate: { ...amount('Return rate', 100), default: 0 },
  units: { type: 'integer', label: 'Units per month', min: 1, max: 1e6, default: 100 },
};

router.post('/simulate', async (req, res) => {
  const { productId, adSpendPerUnit, returnRate, units, ...entered } = validate(req.body, simulateRules);
  const product = await db.products.findById(productId);
  if (!product) throw badRequest('Choose a product', { productId: 'Choose a product' });
  const changes = Object.fromEntries(Object.entries(entered).filter(([, value]) => value !== null));
  res.json(simulate(product, changes, { units, adSpendPerUnit, returnRate, gst: readGst(req.body.gst) }));
});

export default router;
