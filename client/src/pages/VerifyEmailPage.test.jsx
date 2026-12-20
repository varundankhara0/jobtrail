import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { tokenStore } from '../api/client.js';
import { PublicOnlyRoute } from '../components/RouteGuards.jsx';
import { jsonResponse, mockFetch, renderWithProviders } from '../test/utils.jsx';
import LoginPage from './LoginPage.jsx';
import RegisterPage from './RegisterPage.jsx';
import VerifyEmailPage from './VerifyEmailPage.jsx';

const user = { id: '1', name: 'Ada', email: 'ada@example.com', isVerified: true };

function renderAuthPages(route) {
  return renderWithProviders(
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Route>
      <Route path="/" element={<h1>Dashboard</h1>} />
    </Routes>,
    { route },
  );
}

const fromRegister = { pathname: '/verify-email', state: { email: 'ada@example.com' } };

describe('VerifyEmailPage', () => {
  it('verifies the code, stores the token and continues to the app', async () => {
    const fetchMock = mockFetch({
      'POST /api/auth/verify-email': () => jsonResponse(200, { data: { user, token: 'jwt-token' } }),
    });
    renderAuthPages(fromRegister);

    expect(screen.getByText('We sent a 6-digit code to ada@example.com.')).toBeInTheDocument();
    // Non-digits are ignored, so a pasted "123 456" becomes "123456".
    await userEvent.type(screen.getByLabelText('Verification code'), '123 456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(tokenStore.get()).toBe('jwt-token');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'ada@example.com', code: '123456' });
  });

  it('shows the API error for a wrong code', async () => {
    mockFetch({
      'POST /api/auth/verify-email': () => jsonResponse(400, { error: { message: 'Invalid verification code' } }),
    });
    renderAuthPages(fromRegister);
    await userEvent.type(screen.getByLabelText('Verification code'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid verification code');
    expect(tokenStore.get()).toBeNull();
  });

  it('checks the code format before calling the API', async () => {
    const fetchMock = mockFetch({});
    renderAuthPages(fromRegister);
    await userEvent.type(screen.getByLabelText('Verification code'), '123');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the 6-digit code from the email.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks for the email and allows resending when opened directly', async () => {
    const fetchMock = mockFetch({
      'POST /api/auth/resend-code': () => jsonResponse(200, { data: { message: 'ok' } }),
    });
    renderAuthPages('/verify-email');

    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Resend code' }));

    expect(await screen.findByText(/a new code is on its way/)).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'ada@example.com' });
    // A cooldown starts after sending.
    expect(screen.getByRole('button', { name: /Resend code in \d+s/ })).toBeDisabled();
  });
});

describe('signup and login hand-off to verification', () => {
  it('goes to the verify page after registering, without logging in', async () => {
    mockFetch({
      'POST /api/auth/register': () =>
        jsonResponse(201, { data: { email: 'ada@example.com', verificationRequired: true } }),
    });
    renderAuthPages('/register');

    await userEvent.type(screen.getByLabelText('Name'), 'Ada');
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Password123');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'Password123');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(screen.getByText('We sent a 6-digit code to ada@example.com.')).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
  });

  it('sends an unverified user from login to the verify page', async () => {
    mockFetch({
      'POST /api/auth/login': () =>
        jsonResponse(403, { error: { message: 'Please verify your email.', code: 'EMAIL_NOT_VERIFIED' } }),
    });
    renderAuthPages('/login');

    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Password123');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(screen.getByText('We sent a 6-digit code to ada@example.com.')).toBeInTheDocument();
  });
});
