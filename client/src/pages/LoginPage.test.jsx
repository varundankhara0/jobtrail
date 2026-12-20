import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { tokenStore } from '../api/client.js';
import { PublicOnlyRoute } from '../components/RouteGuards.jsx';
import { jsonResponse, mockFetch, renderWithProviders } from '../test/utils.jsx';
import LoginPage from './LoginPage.jsx';

function ApplicationsStub() {
  const location = useLocation();
  return <h1>Applications {location.search}</h1>;
}

function renderLogin(route = '/login') {
  return renderWithProviders(
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route path="/" element={<h1>Dashboard</h1>} />
      <Route path="/applications" element={<ApplicationsStub />} />
    </Routes>,
    { route },
  );
}

const loginSucceeds = () =>
  mockFetch({
    'POST /api/auth/login': () =>
      jsonResponse(200, { data: { token: 'jwt-token', user: { id: '1', name: 'Ada', email: 'ada@example.com' } } }),
  });

async function fillAndSubmit(email, password) {
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginPage', () => {
  it('asks for both fields before calling the API', async () => {
    const fetchMock = mockFetch({});
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email and password.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the API error for wrong credentials', async () => {
    mockFetch({
      'POST /api/auth/login': () => jsonResponse(401, { error: { message: 'Invalid email or password' } }),
    });
    renderLogin();
    await fillAndSubmit('ada@example.com', 'wrong-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(tokenStore.get()).toBeNull();
  });

  it('stores the token and redirects to the dashboard on success', async () => {
    const fetchMock = loginSucceeds();
    renderLogin();
    await fillAndSubmit('ada@example.com', 'Password123');

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(tokenStore.get()).toBe('jwt-token');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'ada@example.com', password: 'Password123' });
  });

  it('returns to the page the user originally asked for, filters included', async () => {
    loginSucceeds();
    renderLogin({ pathname: '/login', state: { from: { pathname: '/applications', search: '?status=offer' } } });
    await fillAndSubmit('ada@example.com', 'Password123');
    expect(await screen.findByRole('heading', { name: 'Applications ?status=offer' })).toBeInTheDocument();
  });
});
