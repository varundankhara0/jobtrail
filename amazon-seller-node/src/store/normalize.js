import mongoose from 'mongoose';

/** Turns a database document into a plain object with string ids. */
export function normalize(value) {
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  if (Array.isArray(value)) return value.map(normalize);
  const plain = {};
  for (const [key, item] of Object.entries(value)) {
    if (key !== '__v') plain[key] = normalize(item);
  }
  return plain;
}
