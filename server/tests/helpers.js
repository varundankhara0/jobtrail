import request from 'supertest';
import { createApp } from '../src/app.js';
import { testOutbox } from '../src/services/mailer.js';

export const app = createApp();

let counter = 0;

/** The most recent verification code emailed to `email` during this test. */
export function lastCodeFor(email) {
  const mail = testOutbox.filter((m) => m.to === email).at(-1);
  return mail?.text.match(/\b(\d{6})\b/)?.[1];
}

/** Registers a user without verifying them. Returns the request body used. */
export async function registerUnverified(overrides = {}) {
  counter += 1;
  const body = {
    name: 'Test User',
    email: `user${counter}@example.com`,
    password: 'Password123',
    ...overrides,
  };
  await request(app).post('/api/auth/register').send(body).expect(201);
  return body;
}

/** Registers and verifies a fresh user through the API; returns { user, token, auth }. */
export async function registerUser(overrides = {}) {
  const { email } = await registerUnverified(overrides);
  const res = await request(app)
    .post('/api/auth/verify-email')
    .send({ email: email.toLowerCase(), code: lastCodeFor(email.toLowerCase()) })
    .expect(200);
  const { user, token } = res.body.data;
  return { user, token, auth: { Authorization: `Bearer ${token}` } };
}
