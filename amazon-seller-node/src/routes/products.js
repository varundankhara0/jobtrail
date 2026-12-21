import { Router } from 'express';
import { loadStoreData } from '../services/dataService.js';
import { computePnl, unitEconomics } from '../services/profitEngine.js';
import { logMovement } from '../services/stockService.js';
import { db } from '../store/index.js';
import { conflict, notFound } from '../utils/ApiError.js';
import { FULFILLMENT, PRODUCT_STATUS } from '../utils/constants.js';
import { matchesOption, matchesText, sortRows } from '../utils/list.js';
import { round } from '../utils/math.js';
import { validate } from '../utils/validate.js';

const router = Router();
const fee = (label) => ({ type: 'number', label, min: 0, default: 0 });
const optionalText = (label, max = 120) => ({ type: 'string', label, max, default: '' });

const editRules = {
  asin: {
    type: 'string', label: 'ASIN', required: true, upper: true,
    pattern: /^[A-Z0-9]{10}$/, patternMessage: 'must be 10 letters or digits',
  },
  title: { type: 'string', label: 'Title', required: true, max: 200 },
  category: { type: 'string', label: 'Category', required: true, max: 60 },
  brand: optionalText('Brand'),
  variant: optionalText('Variant'),
  supplierName: optionalText('Supplier name'),
  sellingPrice: { type: 'number', label: 'Selling price', required: true, min: 1 },
  cogs: { type: 'number', label: 'COGS', required: true, min: 0 },
  referralFee: { ...fee('Referral fee'), required: true },
  shippingFee: { ...fee('FBA / shipping fee'), required: true },
  packagingFee: fee('Packaging fee'),
  closingFee: fee('Closing fee'),
  gstPercent: { type: 'number', label: 'GST %', min: 0, max: 100, default: 0 },
  fulfillmentType: { type: 'enum', label: 'Fulfillment', values: FULFILLMENT, required: true },
  reorderLevel: { type: 'integer', label: 'Reorder level', required: true, min: 0, max: 1e6 },
  leadTimeDays: { type: 'integer', label: 'Lead time', min: 0, max: 365, default: null },
  imageUrl: { type: 'url', label: 'Image URL', default: '' },
  listingUrl: { type: 'url', label: 'Listing URL', default: '' },
  notes: optionalText('Notes', 2000),
  status: { type: 'enum', label: 'Status', values: PRODUCT_STATUS, default: 'Active' },
};

// The SKU is the link to past records, and stock only changes through logged
// movements, so both can be set on create but not on edit.
const createRules = {
  sku: {
    type: 'string', label: 'SKU', required: true, upper: true, max: 40,
    pattern: /^[A-Z0-9][A-Z0-9._-]*$/, patternMessage: 'can only use letters, digits, dot, dash and underscore',
  },
  stockQty: { type: 'integer', label: 'Stock quantity', required: true, min: 0, max: 1e6 },
  ...editRules,
};

const withUnit = (product) => {
  const unit = unitEconomics(product);
  return { ...product, profitPerUnit: unit.profit, marginPercent: unit.marginPercent };
};

const sorters = {
  newest: (row) => new Date(row.createdAt).getTime(),
  title: (row) => row.title,
  price: (row) => row.sellingPrice,
  stock: (row) => row.stockQty,
  profit: (row) => row.profitPerUnit,
  margin: (row) => row.marginPercent,
};

router.get('/', async (req, res) => {
  const { search, category, fulfillment, status } = req.query;
  const all = (await db.products.find()).map(withUnit);
  const rows = all.filter(
    (row) =>
      matchesText(search, row.sku, row.asin, row.title) &&
      matchesOption(category, row.category) &&
      matchesOption(fulfillment, row.fulfillmentType) &&
      matchesOption(status, row.status)
  );
  res.json({
    items: sortRows(rows, req.query, sorters, { sort: 'newest', dir: 'desc' }),
    total: all.length,
    categories: [...new Set(all.map((row) => row.category))].sort(),
  });
});

router.get('/:id', async (req, res) => {
  const product = await db.products.findById(req.params.id);
  if (!product) throw notFound('Product');
  const data = await loadStoreData();
  const own = (rows) => rows.filter((row) => row.productId === product._id);
  const pnl = computePnl({
    orders: own(data.orders),
    returns: own(data.returns),
    campaigns: own(data.campaigns),
  });
  res.json({
    product,
    unit: unitEconomics(product),
    lifetime: {
      ...pnl,
      profitPerUnit: pnl.unitsSold ? round(pnl.netProfit / pnl.unitsSold) : null,
    },
  });
});

router.post('/', async (req, res) => {
  const product = await db.products.create(validate(req.body, createRules));
  if (product.stockQty > 0) {
    await logMovement(product, { type: 'Manual Adjustment', qtyChange: product.stockQty, note: 'Opening stock' });
  }
  res.status(201).json(product);
});

router.put('/:id', async (req, res) => {
  const product = await db.products.updateOne({ _id: await existingId(req) }, { set: validate(req.body, editRules) });
  res.json(product);
});

router.patch('/:id/status', async (req, res) => {
  const { status } = validate(req.body, { status: { ...editRules.status, required: true } });
  res.json(await db.products.updateOne({ _id: await existingId(req) }, { set: { status } }));
});

router.patch('/:id/notes', async (req, res) => {
  const { notes = '' } = validate(req.body, { notes: editRules.notes });
  res.json(await db.products.updateOne({ _id: await existingId(req) }, { set: { notes } }));
});

router.delete('/:id', async (req, res) => {
  const productId = await existingId(req);
  const linked = await Promise.all(
    [db.orders, db.returns, db.ad_campaigns, db.purchase_orders].map((collection) => collection.count({ productId }))
  );
  if (linked.some((count) => count > 0)) {
    throw conflict('This product has orders, returns, ads or purchase orders. Set it to Inactive to keep that history');
  }
  await db.stock_movements.deleteMany({ productId });
  await db.products.deleteMany({ _id: productId });
  res.json({ ok: true });
});

async function existingId(req) {
  const product = await db.products.findById(req.params.id);
  if (!product) throw notFound('Product');
  return product._id;
}

export default router;
