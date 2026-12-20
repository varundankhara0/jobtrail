import request from 'supertest';
import { createApp } from '../src/app.js';

export const app = createApp();

let counter = 0;

/** Registers a fresh user through the API and returns { user, token, auth }. */
export async function registerUser(overrides = {}) {
  counter += 1;
  const body = {
    name: 'Test User',
    email: `user${counter}@example.com`,
    password: 'Password123',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/register').send(body).expect(201);
  const { user, token } = res.body.data;
  return { user, token, auth: { Authorization: `Bearer ${token}` } };
}
