export const round = (value, places = 2) => {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
export const sum = (rows, read = (row) => row) => rows.reduce((total, row) => total + (read(row) || 0), 0);
/** part ÷ whole × 100, or null when there is nothing to divide by. */
export const percent = (part, whole) => (whole > 0 ? round((part / whole) * 100) : null);
export const mean = (values) => (values.length ? sum(values) / values.length : 0);
export const stdDev = (values) => {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(sum(values, (value) => (value - average) ** 2) / (values.length - 1));
};
export const indexBy = (rows, read) => new Map(rows.map((row) => [read(row), row]));
export function groupBy(rows, read) {
  const groups = new Map();
  for (const row of rows) {
    const key = read(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}
