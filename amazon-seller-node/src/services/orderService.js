import { db } from '../store/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { today } from '../utils/dates.js';
import { round, sum } from '../utils/math.js';
import { costSnapshot } from './profitEngine.js';
import { changeStock, logMovement, moveStock } from './stockService.js';

export async function returnedUnits(orderId) {
  return sum(await db.returns.find({ orderId }), (item) => item.qty);
}

/** Records whatever has not been returned yet as one "Needs Check" return. */
async function returnRemaining(order) {
  const qty = order.qty - (await returnedUnits(order.orderId));
  if (qty <= 0) return;
  await db.returns.create({
    orderId: order.orderId,
    productId: order.productId,
    sku: order.sku,
    qty,
    refundAmount: round(qty * order.unitPrice),
    returnFee: 0,
    reason: 'Other',
    condition: 'Needs Check',
    returnDate: today() > order.orderDate ? today() : order.orderDate,
    note: 'Created automatically when the order was marked Returned',
    unitCogs: order.unitCosts.cogs,
    gstPercent: order.unitCosts.gstPercent,
  });
}

export async function createOrder(data) {
  const product = await db.products.findById(data.productId);
  if (!product) throw badRequest('Choose a product', { productId: 'Choose a product' });
  if (product.status !== 'Active') {
    throw badRequest(`${product.sku} is inactive`, { productId: 'This product is inactive. Activate it first' });
  }
  if (await db.orders.findOne({ orderId: data.orderId })) {
    throw conflict('This order ID already exists', { orderId: 'This order ID already exists' });
  }

  const takesStock = data.status !== 'Cancelled';
  const updated = takesStock ? await moveStock(product._id, -data.qty) : null;
  let order;
  try {
    order = await db.orders.create({ ...data, sku: product.sku, unitCosts: costSnapshot(product) });
  } catch (error) {
    if (updated) await moveStock(product._id, data.qty); // undo, nothing was sold
    throw error;
  }
  if (updated) {
    await logMovement(updated, { type: 'Order', qtyChange: -data.qty, reference: order.orderId });
  }
  if (order.status === 'Returned') await returnRemaining(order);
  return order;
}

function assertStatusChange(from, to, returned) {
  if (from === to) return;
  if (from === 'Returned') {
    throw conflict('Delete the return entry first to change a returned order', {
      status: 'Delete the return entry first',
    });
  }
  if (to === 'Cancelled' && from !== 'Pending') {
    throw conflict('Only unshipped (Pending) orders can be cancelled. For a shipped order, record a return', {
      status: 'Only Pending orders can be cancelled',
    });
  }
  if (returned > 0 && to === 'Pending') {
    throw conflict('This order already has a return, so it cannot be Pending', { status: 'This order has a return' });
  }
}

/** Applies any mix of qty, price, date, fulfillment and status changes. */
export async function updateOrder(id, changes) {
  const order = await db.orders.findById(id);
  if (!order) throw notFound('Order');
  if (order.status === 'Cancelled') throw conflict('A cancelled order cannot be changed. Enter a new order instead');

  const returned = await returnedUnits(order.orderId);
  const status = changes.status ?? order.status;
  const qty = changes.qty ?? order.qty;
  assertStatusChange(order.status, status, returned);
  if (qty < returned) {
    throw conflict(`${returned} unit(s) were already returned`, { qty: `Must be at least ${returned}` });
  }
  if (order.status === 'Returned' && qty !== order.qty) {
    throw conflict('The quantity of a returned order cannot change', { qty: 'Order is fully returned' });
  }

  const cancelling = status === 'Cancelled';
  // Extra units leave the shelf now; freed units go back after the order is saved.
  const extra = cancelling ? 0 : qty - order.qty;
  const taken = extra > 0 ? await moveStock(order.productId, -extra) : null;
  const undo = () => (taken ? moveStock(order.productId, extra) : null);

  // The filter rejects the save if another request changed the order meanwhile.
  let saved;
  try {
    const set = { ...changes, status, qty: cancelling ? order.qty : qty };
    saved = await db.orders.updateOne({ _id: id, status: order.status, qty: order.qty }, { set });
  } catch (error) {
    await undo();
    throw error;
  }
  if (!saved) {
    await undo();
    throw conflict('This order was just changed elsewhere. Reload and try again');
  }

  const reference = saved.orderId;
  if (taken) await logMovement(taken, { type: 'Order', qtyChange: -extra, note: 'Order quantity increased', reference });
  if (extra < 0) {
    await changeStock(order.productId, -extra, { type: 'Order', note: 'Order quantity reduced', reference });
  }
  if (cancelling) {
    await changeStock(order.productId, order.qty, { type: 'Order', note: 'Order cancelled, stock restored', reference });
  }
  if (status === 'Returned' && order.status !== 'Returned') await returnRemaining(saved);
  await syncReturnedStatus(saved.orderId);
  return db.orders.findById(id);
}

/** Keeps "Returned" in step with the return entries: set when every unit came back. */
export async function syncReturnedStatus(orderId) {
  const order = await db.orders.findOne({ orderId });
  if (!order || order.status === 'Cancelled') return;
  const allReturned = (await returnedUnits(orderId)) >= order.qty;
  if (allReturned && order.status !== 'Returned') {
    await db.orders.updateOne({ _id: order._id }, { set: { status: 'Returned' } });
  } else if (!allReturned && order.status === 'Returned') {
    await db.orders.updateOne({ _id: order._id }, { set: { status: 'Delivered' } });
  }
}

export async function deleteOrder(id) {
  const order = await db.orders.findById(id);
  if (!order) throw notFound('Order');
  if ((await returnedUnits(order.orderId)) > 0) {
    throw conflict('This order has returns. Delete those return entries first');
  }
  const deleted = await db.orders.deleteMany({ _id: id });
  if (deleted && order.status !== 'Cancelled') {
    await changeStock(order.productId, order.qty, {
      type: 'Order',
      note: 'Order entry deleted, stock restored',
      reference: order.orderId,
    });
  }
}
