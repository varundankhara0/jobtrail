import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, mockFetch } from '../test/utils.jsx';
import { ApiError, request, setUnauthorizedHandler, toFieldErrors, tokenStore } from './client.js';

describe('request', () => {
  it('sends JSON with the stored token and drops empty query params', async () => {
    tokenStore.set('abc123');
    const fetchMock = mockFetch({ 'POST /api/things': () => jsonResponse(201, { data: { id: 1 } }) });

    const result = await request('/things', {
      method: 'POST',
      body: { name: 'x' },
      params: { page: 2, search: '', status: undefined },
    });

    expect(result).toEqual({ data: { id: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url.search).toBe('?page=2');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer abc123', 'Content-Type': 'application/json' });
    expect(init.body).toBe('{"name":"x"}');
  });

  it('returns null for 204 No Content', async () => {
    mockFetch({ 'DELETE /api/things/1': () => ({ ok: true, status: 204 }) });
    await expect(request('/things/1', { method: 'DELETE' })).resolves.toBeNull();
  });

  it('throws ApiError with the server message and field details', async () => {
    const details = [{ field: 'company', message: 'Company is required' }];
    mockFetch({ 'POST /api/things': () => jsonResponse(400, { error: { message: 'Validation failed', details } }) });

    const error = await request('/things', { method: 'POST', body: {} }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'Validation failed', status: 400, details });
    expect(toFieldErrors(error)).toEqual({ company: 'Company is required' });
  });

  it('reports network failures in plain language', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('/things')).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/reach the server/) });
  });

  it('calls the unauthorized handler when a logged-in request gets 401', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    tokenStore.set('expired');
    mockFetch({ 'GET /api/things': () => jsonResponse(401, { error: { message: 'Invalid or expired token' } }) });

    await expect(request('/things')).rejects.toThrow('Invalid or expired token');
    expect(onUnauthorized).toHaveBeenCalledOnce();
    setUnauthorizedHandler(null);
  });
});
