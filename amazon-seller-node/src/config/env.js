import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

const bool = (value) => String(value).toLowerCase() === 'true';
const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  port: number(process.env.PORT, 3000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/amazon_seller_intelligence',
  forceJson: bool(process.env.FORCE_JSON_DB),
  jsonPath: process.env.JSON_DB_PATH || path.join(ROOT, 'data', 'mock-db.json'),
  seller: {
    name: process.env.SELLER_NAME || 'Demo Seller',
    email: (process.env.SELLER_EMAIL || 'seller@demo.com').trim().toLowerCase(),
    password: process.env.SELLER_PASSWORD || 'Demo@1234',
  },
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex'),
  jwtSecretIsTemporary: !process.env.JWT_SECRET,
  jwtHours: number(process.env.JWT_EXPIRES_HOURS, 12),
  cookieSecure: bool(process.env.COOKIE_SECURE),
  targetAcos: number(process.env.TARGET_ACOS, 30),
  llmApiKey: process.env.LLM_API_KEY || '',
};
