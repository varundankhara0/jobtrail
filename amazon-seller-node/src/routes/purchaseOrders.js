import { Router } from 'express';
import { changeStock } from '../services/stockService.js';
import { db } from '../store/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { PO_STATUS } from '../utils/constants.js';
import { dayKey, today } from '../utils/dates.js';
import { indexBy } from '../utils/math.js';
import { validate } from '../utils/validate.js';

const router = Router();

const rules = {
  productId: { type: 'string', label: 'Product', required: true },
  poNumber: { type: 'string', label: 'PO number', upper: true, max: 40 },
  supplierName: { type: 'string', label: 'Supplier', max: 120 },
  qty: { type: 'integer', label: 'Quantity', required: true, min: 1, max: 1e6 },
  unitCost: { type: 'number', label: 'Unit cost', min: 0 },
  orderDate: { type: 'date', label: 'Order date', required: true, notFuture: true },
  expectedDate: { type: 'date', label: 'Expected date' },
  note: { type: 'string', label: 'Note', max: 300, default: '' },
};

router.get('/', async (_req, res) => {
  const [rows, products] = await Promise.all([db.purchase_orders.find({}, { sort: { orderDate: -1, _id: -1 } }), db.products.find()]);
  const productById = indexBy(products, (product) => product._id);
  res.json({ items: rows.map((row) => ({ ...row, title: productById.get(row.productId)?.title ?? '' })) });
});

router.post('/', async (req, res) => {
  const data = validate(req.body, rules);
  const product = await db.products.findById(data.productId);
  if (!product) throw badRequest('Choose a product', { productId: 'Choose a product' });
  if (data.expectedDate && data.expectedDate < data.orderDate) {
    throw badRequest('Expected date is before the order date', { expectedDate: 'Cannot be before the order date' });
  }
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const saved = await db.purchase_orders.create({
    ...data,
    poNumber: data.poNumber || `PO-${dayKey(data.orderDate).replaceAll('-', '')}-${suffix}`,
    supplierName: data.supplierName || product.supplierName,
    unitCost: data.unitCost ?? product.cogs,
    sku: product.sku,
    status: 'Ordered',
  });
  res.status(201).json(saved);
});

router.patch('/:id/status', async (req, res) => {
  const { status } = validate(req.body, { status: { type: 'enum', label: 'Status', values: PO_STATUS, required: true } });
  const current = await db.purchase_orders.findById(req.params.id);
  if (!current) throw notFound('Purchase order');
  const received = status === 'Received';
  // Only the first "Received" click matches this filter, so stock is added once.
  const saved = await db.purchase_orders.updateOne(
    { _id: current._id, status: { $ne: 'Received' } },
    { set: { status, ...(received && { receivedDate: today() }) } }
  );
  if (!saved) throw conflict('This purchase order was already received');
  if (received) {
    await changeStock(saved.productId, saved.qty, { type: 'Restock', note: 'Purchase order received', reference: saved.poNumber });
  }
  res.json(saved);
});

router.delete('/:id', async (req, res) => {
  const order = await db.purchase_orders.findById(req.params.id);
  if (!order) throw notFound('Purchase order');
  const deleted = await db.purchase_orders.deleteMany({ _id: order._id, status: { $ne: 'Received' } });
  if (!deleted) throw conflict('A received purchase order is part of the stock history and cannot be deleted');
  res.json({ ok: true });
});

export default router;
