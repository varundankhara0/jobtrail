import { db } from '../store/index.js';
import { inRange } from '../utils/dates.js';
import { indexBy } from '../utils/math.js';

/** Loads everything the analytics services need in one go. */
export async function loadStoreData() {
  const [products, orders, returns, campaigns, purchaseOrders] = await Promise.all([
    db.products.find(),
    db.orders.find(),
    db.returns.find(),
    db.ad_campaigns.find(),
    db.purchase_orders.find(),
  ]);
  return { products, orders, returns, campaigns, purchaseOrders, productById: indexBy(products, (p) => p._id) };
}

/** Limits orders, returns and campaigns to a date range, each by its own date. */
export const withinRange = (data, range) => ({
  ...data,
  orders: data.orders.filter((order) => inRange(order.orderDate, range)),
  returns: data.returns.filter((item) => inRange(item.returnDate, range)),
  campaigns: data.campaigns.filter((campaign) => inRange(campaign.date, range)),
});
