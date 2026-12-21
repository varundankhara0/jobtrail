import { Router } from 'express';
import {
  createReturn, deleteReturn, reasonBreakdown, returnRates, returnSummary, setCondition, updateReturn,
} from '../services/returnService.js';
import { loadStoreData, withinRange } from '../services/dataService.js';
import { computePnl } from '../services/profitEngine.js';
import { RETURN_CONDITIONS, RETURN_REASONS } from '../utils/constants.js';
import { parseRange } from '../utils/dates.js';
import { matchesOption, matchesText, paginate, sortRows } from '../utils/list.js';
import { validate } from '../utils/validate.js';

const router = Router();

const editRules = {
  refundAmount: { type: 'number', label: 'Refund amount', required: true, min: 0 },
  returnFee: { type: 'number', label: 'Return fee', min: 0, default: 0 },
  reason: { type: 'enum', label: 'Reason', values: RETURN_REASONS, required: true },
  condition: { type: 'enum', label: 'Condition', values: RETURN_CONDITIONS, required: true },
  returnDate: { type: 'date', label: 'Return date', required: true, notFuture: true },
  note: { type: 'string', label: 'Note', max: 300, default: '' },
};
const createRules = {
  orderId: { type: 'string', label: 'Order ID', required: true, upper: true, max: 40 },
  qty: { type: 'integer', label: 'Quantity', required: true, min: 1, max: 100000 },
  ...editRules,
};

const sorters = {
  date: (row) => new Date(row.returnDate).getTime(),
  refund: (row) => row.refundAmount,
  qty: (row) => row.qty,
  sku: (row) => row.sku,
};

router.get('/', async (req, res) => {
  const { sku, orderId, reason, condition, range = 'all' } = req.query;
  const data = withinRange(await loadStoreData(), parseRange(range));
  const rows = data.returns
    .map((item) => ({ ...item, title: data.productById.get(item.productId)?.title ?? '' }))
    .filter(
      (row) =>
        matchesText(sku, row.sku, row.title) &&
        matchesText(orderId, row.orderId) &&
        matchesOption(reason, row.reason) &&
        matchesOption(condition, row.condition)
    );
  res.json(paginate(sortRows(rows, req.query, sorters, { sort: 'date', dir: 'desc' }), req.query, 15));
});

router.get('/analytics', async (req, res) => {
  const data = withinRange(await loadStoreData(), parseRange(req.query.range));
  res.json({
    summary: { ...returnSummary(data.returns), rate: computePnl(data).returnRate },
    reasons: reasonBreakdown(data.returns),
    products: returnRates(data),
  });
});

router.post('/', async (req, res) => {
  res.status(201).json(await createReturn(validate(req.body, createRules)));
});

router.put('/:id', async (req, res) => {
  res.json(await updateReturn(req.params.id, validate(req.body, editRules)));
});

router.patch('/:id/condition', async (req, res) => {
  const { condition } = validate(req.body, { condition: editRules.condition });
  res.json(await setCondition(req.params.id, condition));
});

router.delete('/:id', async (req, res) => {
  await deleteReturn(req.params.id);
  res.json({ ok: true });
});

export default router;
