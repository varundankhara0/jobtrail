import { queryText } from './validate.js';

const compare = (a, b) => {
  const emptyA = a === null || a === undefined;
  const emptyB = b === null || b === undefined;
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, 'en', { numeric: true });
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Sorts by one of the allowed keys; empty values always go last. */
export function sortRows(rows, query, sorters, fallback) {
  const key = Object.hasOwn(sorters, queryText(query.sort)) ? query.sort : fallback.sort;
  const dir = ['asc', 'desc'].includes(query.dir) ? query.dir : fallback.dir;
  const read = sorters[key];
  return [...rows].sort((rowA, rowB) => {
    const a = read(rowA);
    const b = read(rowB);
    const hasGap = a === null || a === undefined || b === null || b === undefined;
    return hasGap || dir === 'asc' ? compare(a, b) : compare(b, a);
  });
}

export function paginate(rows, query, defaultLimit = 25) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), 200);
  const pages = Math.max(Math.ceil(rows.length / limit), 1);
  const page = Math.min(Math.max(parseInt(query.page, 10) || 1, 1), pages);
  return { items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, pages, limit };
}

export const matchesText = (search, ...values) => {
  const needle = queryText(search).toLowerCase();
  return !needle || values.some((value) => String(value ?? '').toLowerCase().includes(needle));
};

export const matchesOption = (wanted, value) => !queryText(wanted) || wanted === value;
