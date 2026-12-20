import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { app, registerUser } from './helpers.js';

describe('POST /api/auth/register', () => {
  it('creates a user, hashes the password and returns a token', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '  Ada Lovelace ', email: 'ADA@Example.com', password: 'Password123' })
      .expect(201);

    const { user, token } = res.body.data;
    expect(token).toEqual(expect.any(String));
    expect(user).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com' });
    expect(user.id).toEqual(expect.any(String));
    expect(user).not.toHaveProperty('password');
    expect(user).not.toHaveProperty('_id');

    const stored = await User.findOne({ email: 'ada@example.com' }).select('+password');
    expect(stored.password).not.toBe('Password123');
    expect(stored.password).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a duplicate email with 409', async () => {
    await registerUser({ email: 'dup@example.com' });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'DUP@example.com', password: 'Password123' })
      .expect(409);
    expect(res.body.error.message).toMatch(/already exists/);
  });

  it('returns field-level validation errors', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'A', email: 'not-an-email', password: 'short' })
      .expect(400);

    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('rejects unknown fields', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Ada', email: 'a@example.com', password: 'Password123', role: 'admin' })
      .expect(400);
    expect(res.body.error.message).toBe('Validation failed');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials (email is case-insensitive)', async () => {
    await registerUser({ email: 'login@example.com', password: 'Password123' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'Login@Example.com', password: 'Password123' })
      .expect(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe('login@example.com');
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    await registerUser({ email: 'login@example.com', password: 'Password123' });
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'Wrong12345' })
      .expect(401);
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'Password123' })
      .expect(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user for a valid token', async () => {
    const { auth, user } = await registerUser();
    const res = await request(app).get('/api/auth/me').set(auth).expect(200);
    expect(res.body.data.user).toEqual(user);
  });

  it('requires a token', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });

  it('rejects a tampered token', async () => {
    const { token } = await registerUser();
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token.slice(0, -2)}xx`)
      .expect(401);
  });

  it('rejects a token for a deleted user', async () => {
    const { auth, user } = await registerUser();
    await User.findByIdAndDelete(user.id);
    const res = await request(app).get('/api/auth/me').set(auth).expect(401);
    expect(res.body.error.message).toBe('User no longer exists');
  });
});
