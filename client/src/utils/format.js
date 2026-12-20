// appliedOn / followUpOn are calendar dates stored as UTC midnight, so they are
// formatted in UTC; otherwise users west of UTC would see the previous day.
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '-';
}

export function formatDateTime(value) {
  return value ? dateTimeFormat.format(new Date(value)) : '-';
}

/** "2026-12-20T00:00:00.000Z" -> "2026-12-20" (the format <input type="date"> uses). */
export function toDateInputValue(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : '';
}

export function todayDateValue() {
  return new Date().toISOString().slice(0, 10);
}

export function isPastDate(value) {
  return Boolean(value) && toDateInputValue(value) < todayDateValue();
}
