import mongoose from 'mongoose';
import { normalize } from './normalize.js';

const isId = (id) => typeof id === 'string' && mongoose.isValidObjectId(id);

/** Wraps a Mongoose model in the small interface the app uses. */
export function createMongoCollection(Model) {
  return {
    async find(filter = {}, { sort, limit } = {}) {
      const query = Model.find(filter).lean();
      if (sort) query.sort(sort);
      if (limit) query.limit(limit);
      return normalize(await query);
    },
    async findOne(filter) {
      return normalize(await Model.findOne(filter).lean());
    },
    async findById(id) {
      return isId(id) ? normalize(await Model.findById(id).lean()) : null;
    },
    async count(filter = {}) {
      return Model.countDocuments(filter);
    },
    async create(data) {
      const doc = await Model.create(data);
      return normalize(doc.toObject());
    },
    async insertMany(rows) {
      return normalize((await Model.insertMany(rows)).map((doc) => doc.toObject()));
    },
    /** Atomic: changes one document only if it still matches `filter`. Returns it, or null. */
    async updateOne(filter, { set, inc } = {}) {
      const change = { ...(set && { $set: set }), ...(inc && { $inc: inc }) };
      const doc = await Model.findOneAndUpdate(filter, change, {
        returnDocument: 'after',
        runValidators: true,
      }).lean();
      return normalize(doc);
    },
    async deleteMany(filter = {}) {
      return (await Model.deleteMany(filter)).deletedCount;
    },
  };
}
