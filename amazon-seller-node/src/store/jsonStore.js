import fs from 'node:fs';
import path from 'node:path';
import { normalize } from './normalize.js';

/** One JSON file holding every collection. Reads are cached, writes are atomic. */
class JsonFile {
  constructor(filePath, models) {
    this.filePath = filePath;
    this.models = models;
    this.data = null;
    this.loadedAt = 0;
  }

  modifiedAt() {
    try {
      return fs.statSync(this.filePath).mtimeMs;
    } catch {
      return 0;
    }
  }

  read() {
    // Reload when another process (npm run seed / clear) has changed the file.
    const modifiedAt = this.modifiedAt();
    if (this.data && modifiedAt === this.loadedAt) return this.data;

    let raw = {};
    if (modifiedAt) {
      try {
        raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      } catch {
        const backup = `${this.filePath}.corrupt-${Date.now()}`;
        fs.renameSync(this.filePath, backup);
        console.warn(`[store] ${path.basename(this.filePath)} was not valid JSON. Kept a copy at ${backup}`);
      }
    }
    this.data = {};
    for (const [name, Model] of Object.entries(this.models)) {
      // Casting through the schema turns ISO strings back into Date objects.
      this.data[name] = (raw[name] ?? []).map((row) => normalize(new Model(row).toObject()));
    }
    this.loadedAt = this.modifiedAt();
    return this.data;
  }

  write() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const text = JSON.stringify(this.data);
    const temp = `${this.filePath}.tmp`;
    try {
      fs.writeFileSync(temp, text);
      fs.renameSync(temp, this.filePath);
    } catch {
      // Windows can briefly lock the target (antivirus, open editor).
      fs.writeFileSync(this.filePath, text);
      fs.rmSync(temp, { force: true });
    }
    this.loadedAt = this.modifiedAt();
  }
}

const comparable = (value) => (value instanceof Date ? value.getTime() : value);

const operators = {
  $gte: (value, limit) => value >= limit,
  $gt: (value, limit) => value > limit,
  $lte: (value, limit) => value <= limit,
  $lt: (value, limit) => value < limit,
  $ne: (value, other) => value !== other,
  $in: (value, list) => list.map(comparable).includes(value),
};

/** Supports the part of MongoDB's filter language that this app uses. */
function matches(row, filter) {
  return Object.entries(filter).every(([key, wanted]) => {
    const value = comparable(row[key]);
    if (wanted && typeof wanted === 'object' && !(wanted instanceof Date)) {
      return Object.entries(wanted).every(([operator, operand]) => {
        if (!operators[operator]) throw new Error(`Unsupported filter operator: ${operator}`);
        return operators[operator](value, comparable(operand));
      });
    }
    return value === comparable(wanted);
  });
}

function sorted(rows, sort) {
  const keys = Object.entries(sort);
  return [...rows].sort((rowA, rowB) => {
    for (const [key, direction] of keys) {
      const a = comparable(rowA[key]);
      const b = comparable(rowB[key]);
      if (a !== b) return (a < b ? -1 : 1) * direction;
    }
    return 0;
  });
}

function createJsonCollection(file, name, Model) {
  const uniqueFields = Object.keys(Model.schema.paths).filter((key) => Model.schema.path(key).options.unique);

  /** Applies schema defaults, casting and validation, exactly as MongoDB mode does. */
  const build = (data) => {
    const doc = new Model(data);
    const error = doc.validateSync();
    if (error) throw error;
    return normalize(doc.toObject());
  };

  const assertUnique = (rows, row) => {
    for (const field of uniqueFields) {
      if (rows.some((other) => other._id !== row._id && other[field] === row[field])) {
        throw Object.assign(new Error(`Duplicate ${field}`), { code: 11000, keyPattern: { [field]: 1 } });
      }
    }
  };

  return {
    async find(filter = {}, { sort, limit } = {}) {
      let rows = file.read()[name].filter((row) => matches(row, filter));
      if (sort) rows = sorted(rows, sort);
      return structuredClone(limit ? rows.slice(0, limit) : rows);
    },
    async findOne(filter) {
      const row = file.read()[name].find((item) => matches(item, filter));
      return row ? structuredClone(row) : null;
    },
    async findById(id) {
      return this.findOne({ _id: String(id) });
    },
    async count(filter = {}) {
      return file.read()[name].filter((row) => matches(row, filter)).length;
    },
    async create(data) {
      return (await this.insertMany([data]))[0];
    },
    async insertMany(items) {
      const rows = file.read()[name];
      const now = new Date();
      const added = [];
      for (const item of items) {
        const row = build({ createdAt: now, updatedAt: now, ...item });
        assertUnique(rows, row);
        assertUnique(added, row);
        added.push(row);
      }
      rows.push(...added);
      file.write();
      return structuredClone(added);
    },
    async updateOne(filter, { set = {}, inc = {} } = {}) {
      const rows = file.read()[name];
      const index = rows.findIndex((row) => matches(row, filter));
      if (index === -1) return null;
      const next = { ...rows[index], ...set, updatedAt: new Date() };
      for (const [key, amount] of Object.entries(inc)) next[key] = (next[key] || 0) + amount;
      const row = build(next);
      assertUnique(rows, row);
      rows[index] = row;
      file.write();
      return structuredClone(row);
    },
    async deleteMany(filter = {}) {
      const data = file.read();
      const before = data[name].length;
      data[name] = data[name].filter((row) => !matches(row, filter));
      file.write();
      return before - data[name].length;
    },
  };
}

export function createJsonStore(filePath, models) {
  const file = new JsonFile(filePath, models);
  file.read();
  return Object.fromEntries(
    Object.entries(models).map(([name, Model]) => [name, createJsonCollection(file, name, Model)])
  );
}

