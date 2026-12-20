import { MongoMemoryServer } from 'mongodb-memory-server';

/**
 * Starts one MongoDB for the whole test run.
 * - If MONGO_URI_TEST is set (e.g. mongodb://127.0.0.1:27017), that server is used.
 * - Otherwise an in-memory MongoDB is started (its binary is downloaded on first use).
 * Each test file then works in its own uniquely named database (see setup.js).
 */
export default async function globalSetup({ provide }) {
  if (process.env.MONGO_URI_TEST) {
    provide('mongoUri', process.env.MONGO_URI_TEST);
    return undefined;
  }

  const mongod = await MongoMemoryServer.create();
  provide('mongoUri', mongod.getUri());
  return () => mongod.stop();
}
