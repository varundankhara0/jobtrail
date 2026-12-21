import { ApiError } from './ApiError.js';
import { addDays, today } from './dates.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}/;
const isEmpty = (value) => value === undefined || value === null || value === '';

function checkString(value, rule) {
  if (typeof value !== 'string' && typeof value !== 'number') return { error: 'must be text' };
  let text = String(value).trim();
  if (rule.upper) text = text.toUpperCase();
  if (rule.max && text.length > rule.max) return { error: `must be at most ${rule.max} characters` };
  if (rule.pattern && !rule.pattern.test(text)) return { error: rule.patternMessage || 'has an invalid format' };
  return { value: text };
}

function checkNumber(value, rule) {
  const parsed = typeof value === 'boolean' || Array.isArray(value) ? NaN : Number(value);
  if (!Number.isFinite(parsed)) return { error: 'must be a number' };
  if (rule.type === 'integer' && !Number.isInteger(parsed)) return { error: 'must be a whole number' };
  if (rule.min !== undefined && parsed < rule.min) return { error: `must be ${rule.min} or more` };
  if (parsed > (rule.max ?? 1e9)) return { error: `must be ${rule.max ?? '1,000,000,000'} or less` };
  return { value: rule.type === 'integer' ? parsed : Math.round(parsed * 100) / 100 };
}

function checkDate(value, rule) {
  const text = String(value).slice(0, 10);
  const parsed = DATE_ONLY.test(text) ? new Date(`${text}T00:00:00.000Z`) : new Date(NaN);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    return { error: 'must be a valid date' };
  }
  if (parsed.getUTCFullYear() < 2000) return { error: 'must be in the year 2000 or later' };
  // One day of slack so a cloud server in another timezone still accepts "today".
  if (rule.notFuture && parsed > addDays(today(), 1)) return { error: 'cannot be in the future' };
  return { value: parsed };
}

function checkUrl(value) {
  try {
    const url = new URL(String(value).trim());
    if (url.protocol === 'http:' || url.protocol === 'https:') return { value: url.href };
  } catch {
    // fall through to the error below
  }
  return { error: 'must be a full http(s) link' };
}

const checkers = {
  string: checkString,
  number: checkNumber,
  integer: checkNumber,
  date: checkDate,
  url: checkUrl,
  enum: (value, rule) =>
    rule.values.includes(value) ? { value } : { error: `must be one of: ${rule.values.join(', ')}` },
};

/**
 * Checks a request body against a small rule set and returns only the known
 * fields. Unknown keys are dropped, so clients cannot set internal fields.
 * With { partial: true } missing fields are skipped instead of required.
 */
export function validate(body, rules, { partial = false } = {}) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const clean = {};
  const fields = {};

  for (const [name, rule] of Object.entries(rules)) {
    const value = input[name];
    const label = rule.label || name;
    if (value === undefined && partial) continue;
    if (isEmpty(value) || (typeof value === 'string' && !value.trim())) {
      if (rule.required) fields[name] = `${label} is required`;
      else if (rule.default !== undefined) clean[name] = rule.default;
      else if (value !== undefined) clean[name] = ['number', 'integer', 'date'].includes(rule.type) ? null : '';
      continue;
    }
    const result = checkers[rule.type](value, rule);
    if (result.error) fields[name] = `${label} ${result.error}`;
    else clean[name] = result.value;
  }

  if (Object.keys(fields).length) throw new ApiError(400, Object.values(fields)[0], fields);
  return clean;
}

/** Reads a query-string value as plain text (ignores arrays and objects). */
export const queryText = (value) => (typeof value === 'string' ? value.trim() : '');
