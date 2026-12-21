import { env } from '../src/config/env.js';
import { forEachStore } from './targets.js';

console.log('Clearing all app data...');
try {
  await forEachStore(async () => {}); // empties every collection, keeps the login
  console.log(`\nReady for your own data. Your login still works: ${env.seller.email}`);
} catch (error) {
  console.error('Clearing failed:', error.message);
  process.exitCode = 1;
}
