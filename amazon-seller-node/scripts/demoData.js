import mongoose from 'mongoose';
import { costSnapshot } from '../src/services/profitEngine.js';
import { addDays, dayKey, today } from '../src/utils/dates.js';

const DAYS = 90;
const newId = () => new mongoose.Types.ObjectId().toString();

/** Repeatable random numbers: every seed run gives the same shape of data. */
function createRandom(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (weights) => {
      const entries = Object.entries(weights);
      let roll = next() * entries.reduce((total, [, weight]) => total + weight, 0);
      return entries.find(([, weight]) => (roll -= weight) < 0)?.[0] ?? entries[0][0];
    },
  };
}

// perDay = average units sold a day, trend = change across the 90 days,
// returns = share of orders returned, endStock = units left today.
const CATALOG = [
  { sku: 'KTL-SS-15', title: 'Stainless Steel Electric Kettle, 1.5 L', category: 'Home & Kitchen', brand: 'HomeSutra', variant: '1.5 L', supplierName: 'Rajkot Metal Works', sellingPrice: 1299, cogs: 520, referralFee: 117, shippingFee: 78, packagingFee: 12, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBA', reorderLevel: 30, leadTimeDays: 12, notes: 'Best seller in winter. Keep extra stock from November to January.', perDay: 1.2, trend: 0.7, returns: 0.03, endStock: 84 },
  { sku: 'EAR-BT-PRO', title: 'Wireless Bluetooth Earbuds with Charging Case', category: 'Electronics', brand: 'SoundNest', variant: 'Black', supplierName: 'Shenzhen Audio Co.', sellingPrice: 1799, cogs: 780, referralFee: 162, shippingFee: 65, packagingFee: 10, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBA', reorderLevel: 25, leadTimeDays: 21, notes: 'New batch arrived last month. Check quality complaints about the left earbud.', perDay: 1.4, trend: 0.3, returns: 0.07, recentReturns: 0.22, reasons: { 'Defective / Not working': 7, 'Not as described': 2, 'Changed mind': 1 }, endStock: 61 },
  { sku: 'YOG-MAT-6', title: 'Anti-Slip Yoga Mat with Carry Strap, 6 mm', category: 'Sports & Fitness', brand: 'FlexiFit', variant: 'Purple', supplierName: 'Meerut Sports Supply', sellingPrice: 899, cogs: 340, referralFee: 90, shippingFee: 92, packagingFee: 15, closingFee: 26, gstPercent: 12, fulfillmentType: 'FBM', reorderLevel: 25, leadTimeDays: 8, notes: '', perDay: 0.9, trend: 0.2, returns: 0.03, endStock: 14 },
  { sku: 'BTL-CU-1L', title: 'Pure Copper Water Bottle, 1 L', category: 'Home & Kitchen', brand: 'HomeSutra', variant: '1 L', supplierName: 'Moradabad Copper Craft', sellingPrice: 749, cogs: 310, referralFee: 82, shippingFee: 55, packagingFee: 10, closingFee: 26, gstPercent: 12, fulfillmentType: 'FBA', reorderLevel: 20, leadTimeDays: 10, notes: 'Supplier shuts for 10 days around Diwali.', perDay: 0.8, trend: 0.1, returns: 0.02, endStock: 0 },
  { sku: 'LED-DSK-01', title: 'LED Desk Lamp with 3 Light Modes', category: 'Home & Kitchen', brand: 'LumaDesk', variant: 'White', supplierName: 'Delhi Lighting House', sellingPrice: 1099, cogs: 460, referralFee: 121, shippingFee: 70, packagingFee: 12, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBM', reorderLevel: 15, leadTimeDays: 9, notes: '', perDay: 0.6, trend: -0.1, returns: 0.04, endStock: 38 },
  { sku: 'TSH-CTN-BLK', title: 'Men\'s Regular Fit Cotton T-Shirt', category: 'Fashion', brand: 'Threadly', variant: 'Black, M', supplierName: 'Tiruppur Knits', sellingPrice: 499, cogs: 210, referralFee: 75, shippingFee: 58, packagingFee: 8, closingFee: 26, gstPercent: 5, fulfillmentType: 'FBA', reorderLevel: 30, leadTimeDays: 10, notes: 'Runs small. A size chart is needed on the listing.', perDay: 1.2, trend: 0, returns: 0.08, reasons: { 'Size / Fit issue': 8, 'Changed mind': 2 }, endStock: 58 },
  { sku: 'CBL-USBC-2M', title: 'USB-C Fast Charging Cable, 2 m Braided', category: 'Electronics', brand: 'SoundNest', variant: 'Grey, 2 m', supplierName: 'Shenzhen Audio Co.', sellingPrice: 299, cogs: 95, referralFee: 27, shippingFee: 45, packagingFee: 5, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBA', reorderLevel: 28, leadTimeDays: 14, notes: '', perDay: 1.6, trend: 0.2, returns: 0.03, endStock: 34 },
  { sku: 'BAG-LPT-156', title: 'Water-Resistant Laptop Backpack, 15.6 inch', category: 'Bags & Luggage', brand: 'CarryKart', variant: 'Navy', supplierName: 'Mumbai Bag Factory', sellingPrice: 1599, cogs: 690, referralFee: 176, shippingFee: 88, packagingFee: 15, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBA', reorderLevel: 15, leadTimeDays: 10, notes: '', perDay: 0.7, trend: 0.3, returns: 0.03, endStock: 47 },
  { sku: 'TOY-BLK-100', title: 'Wooden Building Blocks, 100 Pieces', category: 'Toys & Games', brand: 'LittleKala', variant: '100 pcs', supplierName: 'Channapatna Toys', sellingPrice: 699, cogs: 330, referralFee: 66, shippingFee: 72, packagingFee: 12, closingFee: 26, gstPercent: 12, fulfillmentType: 'FBA', reorderLevel: 15, leadTimeDays: 12, notes: 'Ordered too many for Children\'s Day.', perDay: 0.5, trend: -0.6, returns: 0.02, endStock: 148 },
  { sku: 'SKN-VTC-30', title: 'Vitamin C Face Serum, 30 ml', category: 'Beauty & Care', brand: 'GlowVeda', variant: '30 ml', supplierName: 'Baddi Cosmetics Lab', sellingPrice: 549, cogs: 160, referralFee: 44, shippingFee: 48, packagingFee: 9, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBA', reorderLevel: 20, leadTimeDays: 7, notes: 'Check the expiry date on every batch.', perDay: 1.0, trend: 0.3, returns: 0.02, endStock: 66 },
  { sku: 'CSE-PHN-CLR', title: 'Shockproof Clear Phone Case', category: 'Electronics', brand: 'SoundNest', variant: 'Clear', supplierName: 'Shenzhen Audio Co.', sellingPrice: 249, cogs: 110, referralFee: 32, shippingFee: 52, packagingFee: 6, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBM', reorderLevel: 20, leadTimeDays: 14, notes: 'Many low-price competitors.', perDay: 0.9, trend: -0.1, returns: 0.05, endStock: 42 },
  { sku: 'GRM-TRM-X1', title: 'Cordless Beard Trimmer with 20 Length Settings', category: 'Beauty & Care', brand: 'GroomX', variant: 'Black', supplierName: 'Delhi Grooming Imports', sellingPrice: 1199, cogs: 640, referralFee: 132, shippingFee: 75, packagingFee: 12, closingFee: 26, gstPercent: 18, fulfillmentType: 'FBA', reorderLevel: 12, leadTimeDays: 15, notes: '', perDay: 0.6, trend: 0.1, returns: 0.04, endStock: 33 },
];

// [sku, name, days ago, impressions, clicks, spend, sales, budget type, budget, status]
const CAMPAIGNS = [
  ['EAR-BT-PRO', 'Earbuds | Sponsored Products', 2, 48200, 1010, 7480, 41380, 'Monthly', 9000, 'Active'],
  ['KTL-SS-15', 'Kettle | Exact Match', 4, 31500, 720, 4180, 26840, 'Monthly', 8000, 'Active'],
  ['LED-DSK-01', 'Desk Lamp | Broad Match', 3, 26800, 430, 3560, 7690, 'Monthly', 4000, 'Active'],
  ['TSH-CTN-BLK', 'T-Shirt | Auto Targeting', 5, 22100, 510, 2340, 6490, 'Monthly', 5000, 'Active'],
  ['CSE-PHN-CLR', 'Phone Case | Auto Targeting', 1, 9800, 190, 760, 0, 'Daily', 700, 'Active'],
  ['SKN-VTC-30', 'Vitamin C Serum | Sponsored Brands', 6, 17600, 395, 1980, 5490, 'Monthly', 4500, 'Active'],
  ['BAG-LPT-156', 'Backpack | Sponsored Products', 3, 19400, 340, 2210, 12790, 'Monthly', 5000, 'Active'],
  ['EAR-BT-PRO', 'Earbuds | Last Month', 33, 45100, 940, 6920, 37780, 'Monthly', 9000, 'Paused'],
  ['KTL-SS-15', 'Kettle | Festive Push', 38, 36400, 860, 5240, 28580, 'Monthly', 6000, 'Paused'],
  ['GRM-TRM-X1', 'Trimmer | Category Targeting', 41, 14300, 260, 2480, 8390, 'Monthly', 4000, 'Paused'],
  ['BAG-LPT-156', 'Backpack | Back to Office', 47, 17900, 310, 2060, 11190, 'Monthly', 5000, 'Paused'],
  ['YOG-MAT-6', 'Yoga Mat | Launch Offer', 58, 21600, 480, 2890, 9890, 'Monthly', 3500, 'Paused'],
  ['EAR-BT-PRO', 'Earbuds | Diwali Sale', 64, 52700, 1180, 8350, 48570, 'Monthly', 10000, 'Paused'],
  ['TOY-BLK-100', 'Building Blocks | Gift Season', 71, 12800, 210, 1640, 5590, 'Monthly', 3000, 'Paused'],
];

const DEFAULT_REASONS = { 'Changed mind': 3, 'Damaged in transit': 3, 'Not as described': 2, 'Wrong item sent': 1, 'Late delivery': 1, Other: 1 };

/** Builds a full, consistent data set: every stock level matches its movement log. */
export function buildDemoData() {
  const random = createRandom(20250);
  const now = Date.now();
  const start = addDays(today(), -(DAYS - 1));
  const day = (index) => addDays(start, index);
  // A moment during the given day, never in the future.
  const moment = (date, hour) => new Date(Math.min(date.getTime() + hour * 3_600_000, now));
  const data = { products: [], orders: [], returns: [], stock_movements: [], purchase_orders: [], ad_campaigns: [] };

  CATALOG.forEach((entry, position) => {
    const { perDay, trend, returns, recentReturns, reasons, endStock, ...fields } = entry;
    const product = {
      ...fields,
      _id: newId(),
      asin: `B0DEMO${String(position + 1).padStart(4, '0')}`,
      stockQty: endStock,
      status: 'Active',
      createdAt: moment(addDays(start, -20 + position), 10),
    };
    data.products.push(product);

    const events = []; // { at, type, qtyChange, note, reference }
    const outgoing = Array(DAYS).fill(0);

    for (let index = 0; index < DAYS; index += 1) {
      const date = day(index);
      const weekend = [0, 6].includes(date.getUTCDay()) ? 1.25 : 0.92;
      const rate = (perDay / 1.18) * (1 + trend * (index / DAYS - 0.5)) * weekend;
      let count = Math.floor(rate);
      if (random.next() < rate - count) count += 1;
      if (random.next() < 0.12) count = random.next() < 0.5 ? count + 1 : Math.max(count - 1, 0);

      for (let n = 0; n < count; n += 1) {
        const age = DAYS - 1 - index;
        const qty = Number(random.pick({ 1: 85, 2: 12, 3: 3 }));
        const discounted = random.next() < 0.15;
        const cancelled = random.next() < 0.035;
        const order = {
          _id: newId(),
          orderId: `${random.pick({ 402: 1, 404: 1, 406: 1 })}-${random.int(1000000, 9999999)}-${random.int(1000000, 9999999)}`,
          productId: product._id,
          sku: product.sku,
          qty,
          unitPrice: discounted ? Math.round(product.sellingPrice * 0.95) : product.sellingPrice,
          fulfillmentType: product.fulfillmentType,
          status: cancelled ? 'Cancelled' : age >= 6 ? 'Delivered' : age >= 2 ? 'Shipped' : 'Pending',
          orderDate: date,
          unitCosts: costSnapshot(product),
          createdAt: moment(date, random.int(3, 15)),
        };
        data.orders.push(order);
        outgoing[index] += cancelled ? 0 : qty;
        events.push({ at: order.createdAt, type: 'Order', qtyChange: -qty, reference: order.orderId });
        if (cancelled) {
          events.push({ at: new Date(order.createdAt.getTime() + 1), type: 'Order', qtyChange: qty, note: 'Order cancelled, stock restored', reference: order.orderId });
          continue;
        }

        const chance = age <= 35 && recentReturns ? recentReturns : returns;
        const returnIndex = index + random.int(5, 11);
        if (random.next() >= chance || returnIndex >= DAYS) continue;
        const condition = DAYS - returnIndex <= 5 ? 'Needs Check' : random.pick({ Sellable: 6, Unsellable: 4 });
        const returnDate = day(returnIndex);
        data.returns.push({
          orderId: order.orderId,
          productId: product._id,
          sku: product.sku,
          qty,
          refundAmount: qty * order.unitPrice,
          returnFee: Math.round(product.shippingFee * 0.6) * qty,
          reason: random.pick(reasons ?? DEFAULT_REASONS),
          condition,
          returnDate,
          unitCogs: product.cogs,
          gstPercent: product.gstPercent,
          createdAt: moment(returnDate, 11),
        });
        order.status = 'Returned';
        if (condition === 'Sellable') {
          events.push({ at: moment(returnDate, 11), type: 'Return', qtyChange: qty, note: 'Sellable return added back', reference: order.orderId });
        }
      }
    }

    // Two received purchase orders per product. Each is smaller than what is
    // sold afterwards, so the running stock never drops below zero.
    [[30, 0.45], [62, 0.6]].forEach(([index, share], batch) => {
      const soldAfter = outgoing.slice(index).reduce((total, qty) => total + qty, 0);
      const qty = Math.floor((soldAfter * share) / 5) * 5;
      if (qty < 5) return;
      const poNumber = `PO-${dayKey(day(index)).replaceAll('-', '')}-${String(position + 1).padStart(2, '0')}${batch + 1}`;
      data.purchase_orders.push({
        poNumber, productId: product._id, sku: product.sku, supplierName: product.supplierName,
        qty, unitCost: product.cogs, orderDate: day(index - product.leadTimeDays), expectedDate: day(index),
        receivedDate: day(index), status: 'Received', createdAt: moment(day(index - product.leadTimeDays), 9),
      });
      events.push({ at: moment(day(index), 2), type: 'Restock', qtyChange: qty, note: 'Purchase order received', reference: poNumber });
    });
    if (position % 4 === 0) {
      events.push({ at: moment(day(20 + position), 16), type: 'Damaged', qtyChange: -2, note: 'Damaged in the warehouse' });
    }

    // Work back from today's stock to the opening quantity, then replay forward.
    events.sort((a, b) => a.at - b.at);
    const opening = endStock - events.reduce((total, event) => total + event.qtyChange, 0);
    events.unshift({ at: moment(addDays(start, -1), 10), type: 'Manual Adjustment', qtyChange: opening, note: 'Opening stock' });
    let balance = 0;
    for (const { at, ...event } of events) {
      balance += event.qtyChange;
      if (balance < 0) throw new Error(`Demo stock for ${product.sku} dropped below zero`);
      data.stock_movements.push({ ...event, productId: product._id, sku: product.sku, balanceAfter: balance, date: at, createdAt: at });
    }
  });

  const bySku = new Map(data.products.map((product) => [product.sku, product]));
  const openOrder = (sku, qty, orderedAgo, dueIn, status) => {
    const product = bySku.get(sku);
    const orderDate = addDays(today(), -orderedAgo);
    data.purchase_orders.push({
      poNumber: `PO-${dayKey(orderDate).replaceAll('-', '')}-${sku.slice(0, 3)}`, productId: product._id, sku,
      supplierName: product.supplierName, qty, unitCost: product.cogs, orderDate,
      expectedDate: addDays(today(), dueIn), status, createdAt: moment(orderDate, 9),
    });
  };
  openOrder('BTL-CU-1L', 40, 7, 3, 'In Transit');
  openOrder('YOG-MAT-6', 30, 2, 6, 'Ordered');

  data.ad_campaigns = CAMPAIGNS.map(
    ([sku, name, daysAgo, impressions, clicks, adSpend, adSales, budgetType, budgetAmount, status]) => ({
      name, productId: bySku.get(sku)._id, sku, impressions, clicks, adSpend, adSales,
      budgetType, budgetAmount, status, date: addDays(today(), -daysAgo),
    })
  );
  return data;
}
