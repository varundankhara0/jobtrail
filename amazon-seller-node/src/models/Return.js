import { Schema, model } from 'mongoose';
import { RETURN_CONDITIONS, RETURN_REASONS } from '../utils/constants.js';

const returnSchema = new Schema(
  {
    orderId: { type: String, required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    refundAmount: { type: Number, required: true, min: 0 },
    returnFee: { type: Number, min: 0, default: 0 },
    reason: { type: String, enum: RETURN_REASONS, required: true },
    condition: { type: String, enum: RETURN_CONDITIONS, required: true },
    returnDate: { type: Date, required: true, index: true },
    note: { type: String, default: '' },
    // Copied from the order so loss calculations match what was sold.
    unitCogs: { type: Number, min: 0, default: 0 },
    gstPercent: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true, collection: 'returns' }
);

export default model('Return', returnSchema);
