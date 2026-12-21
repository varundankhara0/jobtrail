import { Schema, model } from 'mongoose';
import { FULFILLMENT, PRODUCT_STATUS } from '../utils/constants.js';

const money = { type: Number, min: 0, default: 0 };

const productSchema = new Schema(
  {
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    asin: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    brand: { type: String, default: '' },
    variant: { type: String, default: '' },
    supplierName: { type: String, default: '' },
    sellingPrice: { type: Number, required: true, min: 0 },
    cogs: { type: Number, required: true, min: 0 },
    referralFee: money,
    shippingFee: money,
    packagingFee: money,
    closingFee: money,
    gstPercent: { type: Number, min: 0, max: 100, default: 0 },
    fulfillmentType: { type: String, enum: FULFILLMENT, required: true },
    stockQty: { type: Number, required: true, min: 0, default: 0 },
    reorderLevel: { type: Number, required: true, min: 0, default: 0 },
    leadTimeDays: { type: Number, min: 0, default: null },
    imageUrl: { type: String, default: '' },
    listingUrl: { type: String, default: '' },
    notes: { type: String, default: '' },
    status: { type: String, enum: PRODUCT_STATUS, default: 'Active' },
  },
  { timestamps: true, collection: 'products' }
);

export default model('Product', productSchema);
