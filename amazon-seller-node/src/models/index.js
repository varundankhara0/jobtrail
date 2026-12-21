import User from './User.js';
import Product from './Product.js';
import StockMovement from './StockMovement.js';
import PurchaseOrder from './PurchaseOrder.js';
import Order from './Order.js';
import Return from './Return.js';
import AdCampaign from './AdCampaign.js';
import AiInsight from './AiInsight.js';

/** Collection name → Mongoose model. Both data stores are built from this map. */
export const models = {
  users: User,
  products: Product,
  stock_movements: StockMovement,
  purchase_orders: PurchaseOrder,
  orders: Order,
  returns: Return,
  ad_campaigns: AdCampaign,
  ai_insights: AiInsight,
};
