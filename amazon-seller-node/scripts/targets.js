import { env } from '../src/config/env.js';
import { buildSeller } from '../src/services/accountService.js';
import { closeStore, db, openJsonStore, openMongoStore, storeInfo } from '../src/store/index.js';

/**
 * Runs `work` once for each data store: MongoDB (when reachable) and the JSON
 * file, so the offline fallback always holds the same data as the database.
 */
export async function forEachStore(work) {
  const targets = [];
  const mongo = env.forceJson ? null : await openMongoStore();
  if (mongo) targets.push(['MongoDB', mongo]);
  else console.log(`MongoDB skipped: ${env.forceJson ? 'FORCE_JSON_DB=true' : storeInfo.reason}`);
  targets.push(['JSON file', openJsonStore()]);

  try {
    const seller = await buildSeller();
    for (const [name, store] of targets) {
      Object.assign(db, store); // the services read and write through `db`
      for (const collection of Object.values(store)) await collection.deleteMany({});
      await db.users.create(seller);
      await work();
      console.log(`  ✔ ${name}`);
    }
  } finally {
    await closeStore();
  }
}
