import { db } from '../store/index.js';
import { conflict, notFound } from '../utils/ApiError.js';
import { DEFAULT_LEAD_DAYS, OVERSTOCK_DAYS } from '../utils/constants.js';
import { addDays, inRange, lastDays, today } from '../utils/dates.js';
import { groupBy, round, sum } from '../utils/math.js';

const SALES_WINDOW = 30; // days used for average daily sales
const COVER_DAYS = 30; // days of sales a restock should cover

// ---------- calculations ----------

export function stockStatus({ stockQty, reorderLevel, daysLeft, leadTime }) {
  if (stockQty <= 0) return 'Out of Stock';
  if (stockQty <= reorderLevel) return 'Low Stock';
  if (daysLeft !== null && daysLeft > OVERSTOCK_DAYS) return 'Overstock';
  if (daysLeft !== null && daysLeft <= leadTime + 7) return 'Reorder Soon';
  if (stockQty <= reorderLevel * 1.25) return 'Reorder Soon';
  return 'In Stock';
}

/** Days of stock, reorder date and suggested quantity for one product. */
export function stockMetrics(product, unitsSold30, incoming = 0) {
  const avgDailySales = unitsSold30 / SALES_WINDOW;
  const leadTime = product.leadTimeDays ?? DEFAULT_LEAD_DAYS;
  const daysLeft = avgDailySales > 0 ? Math.floor(product.stockQty / avgDailySales) : null;
  const status = stockStatus({ ...product, daysLeft, leadTime });

  // Enough for the supplier wait plus 30 days of sales, on top of the safety level.
  const target = Math.ceil(avgDailySales * (leadTime + COVER_DAYS)) + product.reorderLevel;
  const needsStock = ['Out of Stock', 'Low Stock', 'Reorder Soon'].includes(status);
  return {
    avgDailySales: round(avgDailySales),
    daysLeft,
    leadTime,
    status,
    incoming,
    stockValue: round(product.stockQty * product.cogs),
    // Latest day to order so new stock lands before the shelf is empty.
    reorderBy: daysLeft === null ? null : addDays(today(), Math.max(daysLeft - leadTime, 0)),
    suggestedQty: needsStock ? Math.max(target - product.stockQty - incoming, 0) : 0,
  };
}

export function inventoryRows({ products, orders, purchaseOrders }) {
  const window = lastDays(SALES_WINDOW);
  const recent = orders.filter((order) => order.status !== 'Cancelled' && inRange(order.orderDate, window));
  const soldBy = groupBy(recent, (order) => order.productId);
  const openBy = groupBy(
    purchaseOrders.filter((po) => po.status !== 'Received'),
    (po) => po.productId
  );
  return products.map((product) => ({
    productId: product._id,
    sku: product.sku,
    title: product.title,
    category: product.category,
    productStatus: product.status,
    supplierName: product.supplierName,
    cogs: product.cogs,
    stockQty: product.stockQty,
    reorderLevel: product.reorderLevel,
    ...stockMetrics(
      product,
      sum(soldBy.get(product._id) ?? [], (order) => order.qty),
      sum(openBy.get(product._id) ?? [], (po) => po.qty)
    ),
  }));
}

// ---------- stock changes ----------

/**
 * Adds or removes units in one atomic step. The filter makes it impossible for
 * stock to go below zero, even when two requests arrive together.
 */
export async function moveStock(productId, delta) {
  const filter = { _id: productId, ...(delta < 0 && { stockQty: { $gte: -delta } }) };
  const updated = await db.products.updateOne(filter, { inc: { stockQty: delta } });
  if (updated) return updated;
  const product = await db.products.findById(productId);
  if (!product) throw notFound('Product');
  throw conflict(`Only ${product.stockQty} unit(s) of ${product.sku} in stock, but ${-delta} needed`, {
    qty: `Only ${product.stockQty} in stock`,
  });
}

/** Writes the history row for a change made with moveStock(). */
export const logMovement = (product, { type, qtyChange, note = '', reference = '' }) =>
  db.stock_movements.create({
    productId: product._id,
    sku: product.sku,
    type,
    qtyChange,
    balanceAfter: product.stockQty,
    note,
    reference,
    date: new Date(),
  });

export async function changeStock(productId, qtyChange, details) {
  const product = await moveStock(productId, qtyChange);
  await logMovement(product, { ...details, qtyChange });
  return product;
}
