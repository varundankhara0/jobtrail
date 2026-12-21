import { Router } from 'express';
import { createOrder, deleteOrder, updateOrder } from '../services/orderService.js';
import { db } from '../store/index.js';
import { FULFILLMENT, ORDER_STATUS } from '../utils/constants.js';
import { inRange, parseRange } from '../utils/dates.js';
import { matchesOption, matchesText, paginate, sortRows } from '../utils/list.js';
import { groupBy, indexBy, round, sum } from '../utils/math.js';
import { validate } from '../utils/validate.js';

const router = Router();

const editRules = {
  qty: { type: 'integer', label: 'Quantity', required: true, min: 1, max: 100000 },
  unitPrice: { type: 'number', label: 'Unit price', required: true, min: 0 },
  fulfillmentType: { type: 'enum', label: 'Fulfillment', values: FULFILLMENT, required: true },
  status: { type: 'enum', label: 'Status', values: ORDER_STATUS, required: true },
  orderDate: { type: 'date', label: 'Order date', required: true, notFuture: true },
};
const createRules = {
  orderId: {
    type: 'string', label: 'Order ID', required: true, upper: true, max: 40,
    pattern: /^[A-Z0-9][A-Z0-9-]*$/, patternMessage: 'can only use letters, digits and dashes',
  },
  productId: { type: 'string', label: 'Product', required: true },
  ...editRules,
};

const sorters = {
  date: (row) => new Date(row.orderDate).getTime(),
  orderId: (row) => row.orderId,
  qty: (row) => row.qty,
  total: (row) => row.total,
  status: (row) => row.status,
};

router.get('/', async (req, res) => {
  const { search, status, fulfillment, category, range = 'all' } = req.query;
  const [orders, products, returns] = await Promise.all([
    db.orders.find({}, { sort: { createdAt: -1 } }),
    db.products.find(),
    db.returns.find(),
  ]);
  const productById = indexBy(products, (product) => product._id);
  const returnsOf = groupBy(returns, (item) => item.orderId);
  const period = parseRange(range);
  const rows = orders
    .map((order) => {
      const product = productById.get(order.productId);
      return {
        ...order,
        title: product?.title ?? '',
        category: product?.category ?? '',
        total: round(order.qty * order.unitPrice),
        returnedQty: sum(returnsOf.get(order.orderId) ?? [], (item) => item.qty),
      };
    })
    .filter(
      (row) =>
        inRange(row.orderDate, { start: period.start }) &&
        matchesText(search, row.orderId, row.sku, row.title) &&
        matchesOption(status, row.status) &&
        matchesOption(fulfillment, row.fulfillmentType) &&
        matchesOption(category, row.category)
    );
  const counted = rows.filter((row) => row.status !== 'Cancelled');
  res.json({
    ...paginate(sortRows(rows, req.query, sorters, { sort: 'date', dir: 'desc' }), req.query),
    summary: { units: sum(counted, (row) => row.qty), revenue: round(sum(counted, (row) => row.total)) },
    categories: [...new Set(products.map((product) => product.category))].sort(),
  });
});

router.post('/', async (req, res) => {
  res.status(201).json(await createOrder(validate(req.body, createRules)));
});

router.put('/:id', async (req, res) => {
  res.json(await updateOrder(req.params.id, validate(req.body, editRules)));
});

router.patch('/:id/status', async (req, res) => {
  res.json(await updateOrder(req.params.id, validate(req.body, { status: editRules.status })));
});

router.delete('/:id', async (req, res) => {
  await deleteOrder(req.params.id);
  res.json({ ok: true });
});

export default router;
