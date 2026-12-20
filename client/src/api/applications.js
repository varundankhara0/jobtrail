import { request } from './client.js';

const path = (id = '') => `/applications${id ? `/${encodeURIComponent(id)}` : ''}`;

export const applicationsApi = {
  /** Resolves to { data: Application[], pagination }. */
  list: (params, signal) => request(path(), { params, signal }),
  get: (id, signal) => request(path(id), { signal }).then((r) => r.data),
  create: (body) => request(path(), { method: 'POST', body }).then((r) => r.data),
  update: (id, body) => request(path(id), { method: 'PATCH', body }).then((r) => r.data),
  remove: (id) => request(path(id), { method: 'DELETE' }),
  stats: (signal) => request(path('stats'), { signal }).then((r) => r.data),
};
