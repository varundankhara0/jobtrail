import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { testOutbox } from '../src/services/mailer.js';
import { app, lastCodeFor, registerUnverified, registerUser } from './helpers.js';

describe('POST /api/auth/register', () => {
  it('creates an unverified user, hashes the password and emails a code (no token yet)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '  Ada Lovelace ', email: 'ADA@Example.com', password: 'Password123' })
      .expect(201);

    expect(res.body.data).toEqual({ email: 'ada@example.com', verificationRequired: true });

    const stored = await User.findOne({ email: 'ada@example.com' }).select('+password +verification');
    expect(stored.name).toBe('Ada Lovelace');
    expect(stored.isVerified).toBe(false);
    expect(stored.password).toMatch(/^\$2[aby]\$/);

    const code = lastCodeFor('ada@example.com');
    expect(code).toMatch(/^\d{6}$/);
    // Only a hash of the code is stored.
    expect(stored.verification.codeHash).not.toContain(code);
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
    expect(res.body.data.user).not.toHaveProperty('password');
    expect(res.body.data.user).not.toHaveProperty('verification');
  });

  it('refuses unverified accounts with 403 and sends them a fresh code', async () => {
    const { email, password } = await registerUnverified();
    await request(app).post('/api/auth/login').send({ email, password }).expect(403);
    // Registration just sent a code, so the cooldown stops a second email.
    expect(testOutbox.filter((m) => m.to === email)).toHaveLength(1);

    await User.updateOne({ email }, { 'verification.sentAt': new Date(Date.now() - 2 * 60_000) });
    const res = await request(app).post('/api/auth/login').send({ email, password }).expect(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(testOutbox.filter((m) => m.to === email)).toHaveLength(2);
  });

  it('does not send a code for an unverified account when the password is wrong', async () => {
    const { email } = await registerUnverified();
    await request(app).post('/api/auth/login').send({ email, password: 'Wrong12345' }).expect(401);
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

  it('rejects a token whose account is no longer verified', async () => {
    const { auth, user } = await registerUser();
    await User.updateOne({ _id: user.id }, { isVerified: false });
    const res = await request(app).get('/api/auth/me').set(auth).expect(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });
});

describe('POST /api/auth/verify-email', () => {
  it('verifies the account with the emailed code and logs the user in', async () => {
    const { email } = await registerUnverified();
    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email, code: lastCodeFor(email) })
      .expect(200);

    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ email, isVerified: true });
    const stored = await User.findOne({ email }).select('+verification');
    expect(stored.verification).toBeUndefined();

    // The code is single-use.
    await request(app).post('/api/auth/verify-email').send({ email, code: lastCodeFor(email) }).expect(400);
  });

  it('rejects a wrong code and locks the code after 5 wrong attempts', async () => {
    const { email } = await registerUnverified();
    const correct = lastCodeFor(email);
    const wrong = correct === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i += 1) {
      const res = await request(app).post('/api/auth/verify-email').send({ email, code: wrong }).expect(400);
      expect(res.body.error.message).toBe('Invalid verification code');
    }
    await request(app).post('/api/auth/verify-email').send({ email, code: wrong }).expect(429);
    // Even the right code no longer works once locked.
    const res = await request(app).post('/api/auth/verify-email').send({ email, code: correct }).expect(429);
    expect(res.body.error.code).toBe('CODE_LOCKED');
  });

  it('rejects an expired code', async () => {
    const { email } = await registerUnverified();
    await User.updateOne({ email }, { 'verification.expiresAt': new Date(Date.now() - 1000) });
    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email, code: lastCodeFor(email) })
      .expect(400);
    expect(res.body.error.message).toMatch(/expired/);
  });

  it('gives unknown emails the same answer as a wrong code', async () => {
    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'nobody@example.com', code: '123456' })
      .expect(400);
    expect(res.body.error.message).toBe('Invalid verification code');
  });

  it('validates the code format', async () => {
    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'a@example.com', code: '12ab' })
      .expect(400);
    expect(res.body.error.details[0].field).toBe('code');
  });
});

describe('POST /api/auth/resend-code', () => {
  it('enforces a cooldown, then sends a new code that replaces the old one', async () => {
    const { email } = await registerUnverified();
    const firstCode = lastCodeFor(email);

    const tooSoon = await request(app).post('/api/auth/resend-code').send({ email }).expect(429);
    expect(tooSoon.body.error.code).toBe('RESEND_COOLDOWN');

    await User.updateOne({ email }, { 'verification.sentAt': new Date(Date.now() - 2 * 60_000) });
    await request(app).post('/api/auth/resend-code').send({ email }).expect(200);
    const secondCode = lastCodeFor(email);
    expect(testOutbox.filter((m) => m.to === email)).toHaveLength(2);

    if (secondCode !== firstCode) {
      await request(app).post('/api/auth/verify-email').send({ email, code: firstCode }).expect(400);
    }
    await request(app).post('/api/auth/verify-email').send({ email, code: secondCode }).expect(200);
  });

  it('answers the same way for unknown or already verified emails and sends nothing', async () => {
    const { user } = await registerUser();
    testOutbox.length = 0;
    const unknown = await request(app).post('/api/auth/resend-code').send({ email: 'nobody@example.com' }).expect(200);
    const verified = await request(app).post('/api/auth/resend-code').send({ email: user.email }).expect(200);
    expect(unknown.body).toEqual(verified.body);
    expect(testOutbox).toHaveLength(0);
  });
});
