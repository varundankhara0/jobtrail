// Business dates (order date, return date…) are calendar days, stored as UTC
// midnight so a day never shifts when the server and browser timezones differ.
export const DAY_MS = 86_400_000;

export const today = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

export const addDays = (date, days) => new Date(new Date(date).getTime() + days * DAY_MS);
export const dayKey = (date) => new Date(date).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / DAY_MS);

const RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90 };

/** '7d' → { start, end } covering the last 7 days including today. 'all' → start is null. */
export function parseRange(range = '30d') {
  const end = today();
  const days = RANGE_DAYS[range];
  return days
    ? { range, days, start: addDays(end, -(days - 1)), end }
    : { range: 'all', days: null, start: null, end };
}

/** True when `date` is on or after `start` and not later than the end day. */
export const inRange = (date, { start, end }) => {
  const time = new Date(date).getTime();
  return (!start || time >= start.getTime()) && (!end || time < end.getTime() + DAY_MS);
};

export const lastDays = (days) => ({ start: addDays(today(), -(days - 1)), end: today(), days });
