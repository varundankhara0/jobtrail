import { Schema, model } from 'mongoose';
import { BUDGET_TYPES, CAMPAIGN_STATUS } from '../utils/constants.js';

const adCampaignSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true },
    impressions: { type: Number, min: 0, default: 0 },
    clicks: { type: Number, min: 0, default: 0 },
    adSpend: { type: Number, min: 0, default: 0 },
    adSales: { type: Number, min: 0, default: 0 },
    budgetType: { type: String, enum: BUDGET_TYPES, required: true },
    budgetAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: CAMPAIGN_STATUS, default: 'Active' },
    date: { type: Date, required: true, index: true },
  },
  { timestamps: true, collection: 'ad_campaigns' }
);

export default model('AdCampaign', adCampaignSchema);
