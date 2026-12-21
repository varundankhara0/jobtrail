// Import this first: it points the app at a throw-away store before anything loads .env.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FORCE_JSON_DB ??= 'true';
process.env.JSON_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'seller-test-')), 'db.json');
process.env.SELLER_EMAIL = 'owner@example.test';
process.env.SELLER_PASSWORD = 'Test-only-123';
process.env.JWT_SECRET = 'test-secret';
process.env.TARGET_ACOS = '30';

// The suite empties its store, so it refuses to run on a real database.
if (process.env.FORCE_JSON_DB !== 'true' && !/_test($|\?)/.test(process.env.MONGODB_URI ?? '')) {
  throw new Error('For a MongoDB test run, MONGODB_URI must name a database ending in _test');
}
