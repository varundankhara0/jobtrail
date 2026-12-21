export class ApiError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('The server is not responding. Check that it is running', 0);
  }
  if (response.status === 401) {
    window.location.replace('/login');
    return new Promise(() => {}); // the page is leaving, so nothing should continue
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'Something went wrong', response.status, data.fields);
  return data;
}

/** Builds "/path?a=1", leaving out empty values. */
export function withQuery(path, params) {
  const filled = Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined && value !== false);
  const query = new URLSearchParams(filled).toString();
  return query ? `${path}?${query}` : path;
}

export const api = {
  get: (path, params = {}) => request('GET', withQuery(path, params)),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
};
