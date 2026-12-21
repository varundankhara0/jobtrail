import { Schema, model } from 'mongoose';
import { MOVEMENT_TYPES } from '../utils/constants.js';

const stockMovementSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    qtyChange: { type: Number, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
    note: { type: String, default: '' },
    reference: { type: String, default: '' },
    date: { type: Date, required: true, index: true },
  },
  { timestamps: true, collection: 'stock_movements' }
);

export default model('StockMovement', stockMovementSchema);
