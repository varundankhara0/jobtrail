import { env } from '../src/config/env.js';
import { refreshInsights } from '../src/services/aiEngine.js';
import { db } from '../src/store/index.js';
import { buildDemoData } from './demoData.js';
import { forEachStore } from './targets.js';

console.log('Loading demo data (this replaces everything in the app\'s collections)...');
try {
  const data = buildDemoData();
  await forEachStore(async () => {
    for (const [collection, rows] of Object.entries(data)) await db[collection].insertMany(rows);
    await refreshInsights();
  });
  for (const [collection, rows] of Object.entries(data)) console.log(`  ${String(rows.length).padStart(5)}  ${collection}`);
  console.log(`\nLogin at http://localhost:${env.port}`);
  console.log(`  Email:    ${env.seller.email}`);
  console.log(`  Password: ${env.seller.password}`);
} catch (error) {
  console.error('Seeding failed:', error.message);
  process.exitCode = 1;
}
