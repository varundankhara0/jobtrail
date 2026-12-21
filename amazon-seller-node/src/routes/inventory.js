import { Router } from 'express';
import { loadStoreData } from '../services/dataService.js';
import { changeStock, inventoryRows } from '../services/stockService.js';
import { db } from '../store/index.js';
import { badRequest } from '../utils/ApiError.js';
import { MOVEMENT_TYPES } from '../utils/constants.js';
import { matchesOption, matchesText, paginate } from '../utils/list.js';
import { round, sum } from '../utils/math.js';
import { validate } from '../utils/validate.js';

const router = Router();

router.get('/', async (req, res) => {
  const data = await loadStoreData();
  const products = data.products.filter((product) => product.status === 'Active');
  const all = inventoryRows({ ...data, products });
  const items = all.filter(
    (row) => matchesText(req.query.search, row.sku, row.title) && matchesOption(req.query.status, row.status)
  );
  const counts = {};
  for (const row of all) counts[row.status] = (counts[row.status] ?? 0) + 1;
  res.json({
    items,
    summary: {
      products: all.length,
      units: sum(all, (row) => row.stockQty),
      value: round(sum(all, (row) => row.stockValue)),
      counts,
    },
  });
});

const adjustRules = {
  qtyChange: { type: 'integer', label: 'Quantity', required: true, min: -100000, max: 100000 },
  type: { type: 'enum', label: 'Reason', values: ['Restock', 'Damaged', 'Manual Adjustment'], required: true },
  note: { type: 'string', label: 'Note', max: 300, default: '' },
};

router.post('/:productId/adjust', async (req, res) => {
  const { qtyChange, type, note } = validate(req.body, adjustRules);
  if (qtyChange === 0) throw badRequest('Quantity cannot be zero', { qtyChange: 'Enter at least 1' });
  if (type === 'Restock' && qtyChange < 0) throw badRequest('A restock adds units', { type: 'A restock can only add units' });
  if (type === 'Damaged' && qtyChange > 0) throw badRequest('Damaged stock removes units', { type: 'Damaged can only remove units' });
  const product = await changeStock(String(req.params.productId), qtyChange, { type, note });
  res.json({ productId: product._id, sku: product.sku, stockQty: product.stockQty });
});

router.get('/movements', async (req, res) => {
  const { search, type } = req.query;
  const wanted = MOVEMENT_TYPES.includes(type) ? { type } : {};
  const rows = await db.stock_movements.find(wanted, { sort: { date: -1, _id: -1 } });
  res.json(paginate(rows.filter((row) => matchesText(search, row.sku, row.reference, row.note)), req.query, 20));
});

export default router;
