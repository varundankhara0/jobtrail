import { Schema, model } from 'mongoose';
import { INSIGHT_CATEGORIES, INSIGHT_STATUS, PRIORITIES } from '../utils/constants.js';

const aiInsightSchema = new Schema(
  {
    // Stable id of the rule + SKU, e.g. "inventory:out-of-stock:BTL-CU-1L"
    key: { type: String, required: true, unique: true },
    category: { type: String, enum: INSIGHT_CATEGORIES, required: true },
    priority: { type: String, enum: PRIORITIES, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    action: { type: String, default: '' },
    sku: { type: String, default: '' },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    status: { type: String, enum: INSIGHT_STATUS, default: 'Active' },
    statusChangedAt: { type: Date, default: null },
    generatedAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'ai_insights' }
);

export default model('AiInsight', aiInsightSchema);
