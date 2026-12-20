const BASE_URL = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'jobtrail.token';

export class ApiError extends Error {
  constructor(message, status, details = [], code = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    // Machine-readable reason from the API, e.g. 'EMAIL_NOT_VERIFIED'.
    this.code = code;
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// Called when an authenticated request comes back 401 (e.g. the token expired),
// so the app can log the user out. Set by AuthProvider.
let unauthorizedHandler = null;
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

/**
 * Small fetch wrapper: adds the JSON + auth headers, builds the query string and
 * turns non-2xx responses into ApiError with the server's message and field details.
 */
export async function request(path, { method = 'GET', body, params, signal } = {}) {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }

  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check that the API is running.', 0);
  }

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token) unauthorizedHandler?.();
    const error = payload?.error;
    throw new ApiError(
      error?.message || `Request failed (${response.status})`,
      response.status,
      error?.details,
      error?.code,
    );
  }
  return payload;
}

/** Turns the server's [{ field, message }] details into { field: message }. */
export function toFieldErrors(error) {
  const entries = (error?.details ?? []).filter((d) => d.field).map((d) => [d.field, d.message]);
  return Object.fromEntries(entries);
}
