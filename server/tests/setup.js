import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import { testOutbox } from '../src/services/mailer.js';

// Each test file gets its own throwaway database, so files can run in parallel
// and tests never touch development data.
beforeAll(async () => {
  await mongoose.connect(inject('mongoUri'), { dbName: `jobtrail_test_${randomUUID()}` });
  await mongoose.connection.syncIndexes();
});

afterEach(async () => {
  testOutbox.length = 0;
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
