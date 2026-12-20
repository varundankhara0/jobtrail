import { request } from './client.js';

export const authApi = {
  /** Resolves to { email, verificationRequired }; no session until the email is verified. */
  register: (body) => request('/auth/register', { method: 'POST', body }).then((r) => r.data),
  /** Resolves to { user, token }. */
  verifyEmail: (body) => request('/auth/verify-email', { method: 'POST', body }).then((r) => r.data),
  resendCode: (email) => request('/auth/resend-code', { method: 'POST', body: { email } }).then((r) => r.data),
  login: (body) => request('/auth/login', { method: 'POST', body }).then((r) => r.data),
  me: (signal) => request('/auth/me', { signal }).then((r) => r.data.user),
};
