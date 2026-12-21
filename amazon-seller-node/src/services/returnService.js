import { db } from '../store/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { RETURN_HIGH, RETURN_WARN } from '../utils/constants.js';
import { groupBy, percent, round, sum } from '../utils/math.js';
import { returnedUnits, syncReturnedStatus } from './orderService.js';
import { changeStock } from './stockService.js';

const restock = (item, note) =>
  changeStock(item.productId, item.qty, { type: 'Return', note, reference: item.orderId });

function assertRefundAndDate({ refundAmount, returnDate }, qty, order) {
  const maxRefund = round(qty * order.unitPrice);
  if (refundAmount !== undefined && refundAmount > maxRefund) {
    throw badRequest(`Refund cannot be more than ₹${maxRefund}`, {
      refundAmount: `Cannot be more than ₹${maxRefund} (qty × order price)`,
    });
  }
  if (returnDate && returnDate < order.orderDate) {
    throw badRequest('Return date is before the order date', { returnDate: 'Cannot be before the order date' });
  }
}

export async function createReturn(data) {
  const order = await db.orders.findOne({ orderId: data.orderId });
  if (!order) throw badRequest('No order with this ID', { orderId: 'No order with this ID' });
  if (['Pending', 'Cancelled'].includes(order.status)) {
    throw badRequest(`A ${order.status.toLowerCase()} order cannot have a return`, {
      orderId: `This order is ${order.status}. Only shipped or delivered orders can be returned`,
    });
  }
  const left = order.qty - (await returnedUnits(order.orderId));
  if (data.qty > left) {
    const message = left > 0 ? `Only ${left} unit(s) left to return` : 'Every unit of this order is already returned';
    throw badRequest(message, { qty: message });
  }
  assertRefundAndDate(data, data.qty, order);

  const item = await db.returns.create({
    ...data,
    productId: order.productId,
    sku: order.sku,
    unitCogs: order.unitCosts.cogs,
    gstPercent: order.unitCosts.gstPercent,
  });
  if (item.condition === 'Sellable') await restock(item, 'Sellable return added back');
  await syncReturnedStatus(order.orderId);
  return item;
}

export async function updateReturn(id, { condition, ...details }) {
  const item = await db.returns.findById(id);
  if (!item) throw notFound('Return');
  const order = await db.orders.findOne({ orderId: item.orderId });
  if (order) assertRefundAndDate(details, item.qty, order);
  // Decide the condition first: it can be refused, and then nothing should change.
  if (condition && condition !== item.condition) await setCondition(id, condition);
  return Object.keys(details).length
    ? db.returns.updateOne({ _id: id }, { set: details })
    : db.returns.findById(id);
}

/** Moves a return out of "Needs Check". Sellable units go back into stock once. */
export async function setCondition(id, condition) {
  if (!['Sellable', 'Unsellable'].includes(condition)) {
    throw badRequest('Choose Sellable or Unsellable', { condition: 'Choose Sellable or Unsellable' });
  }
  const current = await db.returns.findById(id);
  if (!current) throw notFound('Return');
  const item = await db.returns.updateOne({ _id: id, condition: 'Needs Check' }, { set: { condition } });
  if (!item) {
    throw conflict('This item was already checked. To correct it, delete the return and enter it again', {
      condition: 'Already checked',
    });
  }
  if (condition === 'Sellable') await restock(item, 'Checked: sellable, added back');
  return item;
}

export async function deleteReturn(id) {
  const item = await db.returns.findById(id);
  if (!item) throw notFound('Return');
  if (item.condition === 'Sellable') {
    // The units were put back in stock, so take them out again first.
    await changeStock(item.productId, -item.qty, {
      type: 'Return',
      note: 'Return entry deleted, stock reversed',
      reference: item.orderId,
    });
  }
  await db.returns.deleteMany({ _id: id });
  await syncReturnedStatus(item.orderId);
}

// ---------- analytics ----------

export const returnLevel = (rate) => (rate > RETURN_HIGH ? 'High' : rate > RETURN_WARN ? 'Watch' : 'Normal');

/** Units returned for each reason, most common first. */
export function reasonBreakdown(returns) {
  return [...groupBy(returns, (item) => item.reason)]
    .map(([reason, rows]) => ({ reason, units: sum(rows, (row) => row.qty) }))
    .sort((a, b) => b.units - a.units);
}

/** Return rate per product, highest first. Products without sales or returns are skipped. */
export function returnRates({ products, orders, returns }) {
  const soldBy = groupBy(
    orders.filter((order) => order.status !== 'Cancelled'),
    (order) => order.productId
  );
  const returnsBy = groupBy(returns, (item) => item.productId);
  return products
    .map((product) => {
      const own = returnsBy.get(product._id) ?? [];
      const sold = sum(soldBy.get(product._id) ?? [], (order) => order.qty);
      const returned = sum(own, (item) => item.qty);
      const rate = percent(returned, sold);
      return {
        productId: product._id,
        sku: product.sku,
        title: product.title,
        status: product.status,
        sold,
        returned,
        rate,
        level: rate === null ? 'Normal' : returnLevel(rate),
        topReason: reasonBreakdown(own)[0]?.reason ?? null,
      };
    })
    .filter((row) => row.sold > 0 || row.returned > 0)
    .sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
}

export function returnSummary(returns) {
  const lost = returns.filter((item) => item.condition === 'Unsellable');
  const held = returns.filter((item) => item.condition === 'Needs Check');
  const cost = (rows) => sum(rows, (item) => item.qty * item.unitCogs);
  const refunds = sum(returns, (item) => item.refundAmount);
  const fees = sum(returns, (item) => item.returnFee);
  return {
    entries: returns.length,
    units: sum(returns, (item) => item.qty),
    refunds: round(refunds),
    fees: round(fees),
    unsellableUnits: sum(lost, (item) => item.qty),
    unsellableLoss: round(cost(lost)),
    heldUnits: sum(held, (item) => item.qty),
    heldValue: round(cost(held)),
    totalLoss: round(refunds + fees + cost(lost)),
  };
}
