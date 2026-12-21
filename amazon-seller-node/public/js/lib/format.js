const inr = (options) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', ...options });
const whole = inr({ maximumFractionDigits: 0 });
const exact = inr({ minimumFractionDigits: 0, maximumFractionDigits: 2 });
const compact = inr({ notation: 'compact', maximumFractionDigits: 1 });
const count = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const EMPTY = '–';
const has = (value) => value !== null && value !== undefined && Number.isFinite(Number(value));

export const money = (value) => (has(value) ? whole.format(value) : EMPTY); // totals: ₹1,24,500
export const unitMoney = (value) => (has(value) ? exact.format(value) : EMPTY); // per unit: ₹124.50
export const shortMoney = (value) => (has(value) ? compact.format(value) : EMPTY); // axes: ₹1.2L
export const number = (value) => (has(value) ? count.format(value) : EMPTY);
export const percent = (value) => (has(value) ? `${count.format(Math.round(value * 10) / 10)}%` : EMPTY);

const dayFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDayFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const date = (value) => (value ? dayFormat.format(new Date(value)) : EMPTY); // calendar days
export const shortDate = (value) => shortDayFormat.format(new Date(value));
export const dateTime = (value) => (value ? timeFormat.format(new Date(value)) : EMPTY); // moments
export const inputDate = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');
export const todayInput = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};
