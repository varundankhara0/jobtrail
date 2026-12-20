import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { tokenStore } from '../api/client.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../test/utils.jsx';
import ApplicationsPage from './ApplicationsPage.jsx';

const user = { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' };
const acme = {
  id: 'a1',
  company: 'Acme',
  role: 'Frontend Intern',
  status: 'applied',
  location: 'Pune',
  workMode: 'hybrid',
  appliedOn: '2026-12-01T00:00:00.000Z',
  followUpOn: null,
};

function listResponse(items) {
  return jsonResponse(200, {
    data: items,
    pagination: { page: 1, limit: 10, total: items.length, totalPages: 1 },
  });
}

function renderPage(route = '/applications') {
  return renderWithProviders(
    <Routes>
      <Route path="/applications" element={<ApplicationsPage />} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  tokenStore.set('token');
});

describe('ApplicationsPage', () => {
  it('lists applications returned by the API', async () => {
    mockFetch({
      'GET /api/auth/me': () => jsonResponse(200, { data: { user } }),
      'GET /api/applications': () => listResponse([acme]),
    });
    renderPage();

    expect(await screen.findByRole('link', { name: 'Acme' })).toHaveAttribute('href', '/applications/a1');
    expect(screen.getByText('1 application')).toBeInTheDocument();
    expect(screen.getByLabelText('Status for Acme')).toHaveValue('applied');
  });

  it('sends the status filter from the URL and re-queries when it changes', async () => {
    const fetchMock = mockFetch({
      'GET /api/auth/me': () => jsonResponse(200, { data: { user } }),
      'GET /api/applications': () => listResponse([acme]),
    });
    renderPage('/applications?status=applied');
    await screen.findByRole('link', { name: 'Acme' });

    const listCalls = () => fetchMock.mock.calls.filter(([url]) => url.pathname === '/api/applications');
    expect(listCalls()[0][0].searchParams.get('status')).toBe('applied');

    await userEvent.selectOptions(screen.getByLabelText('Filter by status'), 'offer');
    await waitFor(() => expect(listCalls().at(-1)[0].searchParams.get('status')).toBe('offer'));
  });

  it('shows an empty state with no applications', async () => {
    mockFetch({
      'GET /api/auth/me': () => jsonResponse(200, { data: { user } }),
      'GET /api/applications': () => listResponse([]),
    });
    renderPage();
    expect(await screen.findByRole('heading', { name: 'No applications yet' })).toBeInTheDocument();
  });

  it('rolls back an inline status change the API rejects', async () => {
    mockFetch({
      'GET /api/auth/me': () => jsonResponse(200, { data: { user } }),
      'GET /api/applications': () => listResponse([acme]),
      'PATCH /api/applications/a1': () => jsonResponse(500, { error: { message: 'Database unavailable' } }),
    });
    renderPage();

    const select = await screen.findByLabelText('Status for Acme');
    await userEvent.selectOptions(select, 'offer');

    const toast = await screen.findByText(/Could not update status: Database unavailable/);
    expect(within(toast.closest('.toast')).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    expect(select).toHaveValue('applied');
  });
});
