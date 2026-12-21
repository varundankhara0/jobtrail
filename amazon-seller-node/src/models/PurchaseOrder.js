import { Schema, model } from 'mongoose';
import { PO_STATUS } from '../utils/constants.js';

const purchaseOrderSchema = new Schema(
  {
    poNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true },
    supplierName: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true, min: 0 },
    orderDate: { type: Date, required: true },
    expectedDate: { type: Date, default: null },
    receivedDate: { type: Date, default: null },
    status: { type: String, enum: PO_STATUS, default: 'Ordered' },
    note: { type: String, default: '' },
  },
  { timestamps: true, collection: 'purchase_orders' }
);

export default model('PurchaseOrder', purchaseOrderSchema);
