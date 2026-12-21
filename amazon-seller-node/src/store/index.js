import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { models } from '../models/index.js';
import { createMongoCollection } from './mongoStore.js';
import { createJsonStore } from './jsonStore.js';

/**
 * The active data store. After connectStore() it has one entry per collection
 * (db.products, db.orders, …), each with the same methods in both modes.
 */
export const db = {};
export const storeInfo = { mode: null, reason: '' };

const createMongoStore = () =>
  Object.fromEntries(Object.entries(models).map(([name, Model]) => [name, createMongoCollection(Model)]));

/** Connects to MongoDB. Returns the store, or null (with the reason logged) when it is unreachable. */
export async function openMongoStore() {
  try {
    mongoose.set('strictQuery', true);
    mongoose.set('bufferTimeoutMS', 5000);
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 4000 });
    // Make sure the unique indexes exist before accepting writes.
    await Promise.all(Object.values(models).map((Model) => Model.init()));
    return createMongoStore();
  } catch (error) {
    storeInfo.reason = error.message.split('\n')[0];
    await mongoose.disconnect().catch(() => {});
    return null;
  }
}

export const openJsonStore = () => createJsonStore(env.jsonPath, models);

export async function connectStore() {
  const mongo = env.forceJson ? null : await openMongoStore();
  if (mongo) {
    Object.assign(db, mongo);
    storeInfo.mode = 'mongodb';
    console.log(`[store] Connected to MongoDB (database: ${mongoose.connection.name})`);
  } else {
    if (env.forceJson) storeInfo.reason = 'FORCE_JSON_DB=true';
    Object.assign(db, openJsonStore());
    storeInfo.mode = 'json';
    console.warn(`[store] Using the local JSON store at ${env.jsonPath} (${storeInfo.reason})`);
  }
  return storeInfo;
}

export async function closeStore() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
