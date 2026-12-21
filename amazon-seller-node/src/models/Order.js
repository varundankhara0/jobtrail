import { Schema, model } from 'mongoose';
import { FULFILLMENT, ORDER_STATUS } from '../utils/constants.js';

const orderSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    fulfillmentType: { type: String, enum: FULFILLMENT, required: true },
    status: { type: String, enum: ORDER_STATUS, default: 'Pending' },
    orderDate: { type: Date, required: true, index: true },
    // Per-unit costs copied from the product when the order is placed, so later
    // price or fee changes never rewrite past profit.
    unitCosts: {
      cogs: { type: Number, min: 0, default: 0 },
      referralFee: { type: Number, min: 0, default: 0 },
      shippingFee: { type: Number, min: 0, default: 0 },
      packagingFee: { type: Number, min: 0, default: 0 },
      closingFee: { type: Number, min: 0, default: 0 },
      gstPercent: { type: Number, min: 0, default: 0 },
    },
  },
  { timestamps: true, collection: 'orders' }
);

export default model('Order', orderSchema);
