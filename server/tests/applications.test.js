import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Application } from '../src/models/Application.js';
import { app, registerUser } from './helpers.js';

const base = '/api/applications';
const validApplication = {
  company: 'Frigga Cloud Labs',
  role: 'Software Developer Intern',
  status: 'applied',
  location: 'Remote',
  workMode: 'remote',
  jobUrl: 'https://example.com/jobs/1',
  appliedOn: '2026-12-01',
  followUpOn: '2026-12-08',
  notes: 'Referred by a friend',
};

let auth;
let user;

beforeEach(async () => {
  ({ auth, user } = await registerUser());
});

const create = (body = validApplication, headers = auth) =>
  request(app).post(base).set(headers).send(body);

describe('authentication', () => {
  it('rejects requests without a token', async () => {
    await request(app).get(base).expect(401);
    await request(app).post(base).send(validApplication).expect(401);
  });
});

describe('POST /api/applications', () => {
  it('creates an application owned by the user and records the first status', async () => {
    const res = await create().expect(201);
    const { data } = res.body;

    expect(data).toMatchObject({
      company: 'Frigga Cloud Labs',
      status: 'applied',
      owner: user.id,
      appliedOn: '2026-12-01T00:00:00.000Z',
    });
    expect(data.statusHistory).toHaveLength(1);
    expect(data.statusHistory[0].status).toBe('applied');

    expect(await Application.countDocuments({ owner: user.id })).toBe(1);
  });

  it('applies defaults when only the required fields are sent', async () => {
    const res = await create({ company: 'Acme', role: 'Intern' }).expect(201);
    expect(res.body.data).toMatchObject({
      status: 'applied',
      workMode: 'onsite',
      jobUrl: '',
      appliedOn: null,
      followUpOn: null,
    });
  });

  it('requires company and role', async () => {
    const res = await create({ company: '   ' }).expect(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['company', 'role']));
  });

  it.each([
    ['an invalid status', { status: 'ghosted' }, 'status'],
    ['an invalid date', { appliedOn: 'yesterday' }, 'appliedOn'],
    ['a non-URL job link', { jobUrl: 'not a url' }, 'jobUrl'],
    ['a javascript: job link', { jobUrl: 'javascript:alert(1)' }, 'jobUrl'],
    ['an unknown field', { owner: '507f1f77bcf86cd799439011' }, null],
  ])('rejects %s', async (_label, extra, field) => {
    const res = await create({ company: 'Acme', role: 'Intern', ...extra }).expect(400);
    if (field) expect(res.body.error.details.map((d) => d.field)).toContain(field);
    expect(await Application.countDocuments()).toBe(0);
  });
});

describe('GET /api/applications', () => {
  beforeEach(async () => {
    await create({ company: 'Alpha', role: 'Frontend Intern', status: 'applied' });
    await create({ company: 'Beta', role: 'Backend Intern', status: 'interviewing' });
    await create({ company: 'Gamma C++', role: 'Systems Intern', status: 'rejected', location: 'Pune' });
  });

  it('lists only the current user\'s applications, newest first', async () => {
    const other = await registerUser();
    await create({ company: 'Someone else', role: 'x' }, other.auth);

    const res = await request(app).get(base).set(auth).expect(200);
    expect(res.body.data.map((a) => a.company)).toEqual(['Gamma C++', 'Beta', 'Alpha']);
    expect(res.body.pagination).toEqual({ page: 1, limit: 10, total: 3, totalPages: 1 });
  });

  it('filters by status', async () => {
    const res = await request(app).get(base).query({ status: 'interviewing' }).set(auth).expect(200);
    expect(res.body.data.map((a) => a.company)).toEqual(['Beta']);
  });

  it('searches company, role and location case-insensitively', async () => {
    const byRole = await request(app).get(base).query({ search: 'backend' }).set(auth);
    expect(byRole.body.data.map((a) => a.company)).toEqual(['Beta']);

    const byLocation = await request(app).get(base).query({ search: 'pune' }).set(auth);
    expect(byLocation.body.data.map((a) => a.company)).toEqual(['Gamma C++']);
  });

  it('treats regex characters in the search literally', async () => {
    const res = await request(app).get(base).query({ search: 'C++' }).set(auth).expect(200);
    expect(res.body.data.map((a) => a.company)).toEqual(['Gamma C++']);
  });

  it('sorts and paginates', async () => {
    const page1 = await request(app).get(base).query({ sort: 'company', limit: 2 }).set(auth);
    expect(page1.body.data.map((a) => a.company)).toEqual(['Alpha', 'Beta']);
    expect(page1.body.pagination).toMatchObject({ total: 3, totalPages: 2 });

    const page2 = await request(app).get(base).query({ sort: 'company', limit: 2, page: 2 }).set(auth);
    expect(page2.body.data.map((a) => a.company)).toEqual(['Gamma C++']);
  });

  it('validates query parameters', async () => {
    await request(app).get(base).query({ limit: 500 }).set(auth).expect(400);
    await request(app).get(base).query({ sort: 'random' }).set(auth).expect(400);
    await request(app).get(base).query({ status: 'nope' }).set(auth).expect(400);
  });
});

describe('GET/PATCH/DELETE /api/applications/:id', () => {
  let id;

  beforeEach(async () => {
    id = (await create()).body.data.id;
  });

  it('returns one application', async () => {
    const res = await request(app).get(`${base}/${id}`).set(auth).expect(200);
    expect(res.body.data.id).toBe(id);
  });

  it('returns 400 for a malformed id and 404 for a missing one', async () => {
    await request(app).get(`${base}/not-an-id`).set(auth).expect(400);
    await request(app).get(`${base}/507f1f77bcf86cd799439011`).set(auth).expect(404);
  });

  it('hides other users\' applications behind a 404', async () => {
    const other = await registerUser();
    await request(app).get(`${base}/${id}`).set(other.auth).expect(404);
    await request(app).patch(`${base}/${id}`).set(other.auth).send({ status: 'offer' }).expect(404);
    await request(app).delete(`${base}/${id}`).set(other.auth).expect(404);

    const stored = await Application.findById(id);
    expect(stored.status).toBe('applied');
  });

  it('updates fields and appends status changes to the history', async () => {
    const res = await request(app)
      .patch(`${base}/${id}`)
      .set(auth)
      .send({ status: 'interviewing', notes: 'Round 1 booked', followUpOn: null })
      .expect(200);

    expect(res.body.data).toMatchObject({ status: 'interviewing', notes: 'Round 1 booked', followUpOn: null });
    expect(res.body.data.statusHistory.map((h) => h.status)).toEqual(['applied', 'interviewing']);
  });

  it('does not add a history entry when the status is unchanged', async () => {
    const res = await request(app).patch(`${base}/${id}`).set(auth).send({ status: 'applied' }).expect(200);
    expect(res.body.data.statusHistory).toHaveLength(1);
  });

  it('rejects an empty update and invalid values', async () => {
    await request(app).patch(`${base}/${id}`).set(auth).send({}).expect(400);
    await request(app).patch(`${base}/${id}`).set(auth).send({ company: '' }).expect(400);
  });

  it('deletes an application', async () => {
    await request(app).delete(`${base}/${id}`).set(auth).expect(204);
    await request(app).get(`${base}/${id}`).set(auth).expect(404);
    await request(app).delete(`${base}/${id}`).set(auth).expect(404);
  });
});

describe('GET /api/applications/stats', () => {
  const daysFromToday = (n) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + n))
      .toISOString()
      .slice(0, 10);
  };

  it('returns zeros for a new user', async () => {
    const res = await request(app).get(`${base}/stats`).set(auth).expect(200);
    expect(res.body.data).toMatchObject({ total: 0, responseRate: 0, overdueFollowUps: 0, upcomingFollowUps: [] });
  });

  it('counts statuses, response rate and follow-ups', async () => {
    await create({ company: 'W', role: 'r', status: 'wishlist', followUpOn: daysFromToday(1) });
    await create({ company: 'A1', role: 'r', status: 'applied', followUpOn: daysFromToday(-3) });
    await create({ company: 'A2', role: 'r', status: 'applied', followUpOn: daysFromToday(0) });
    await create({ company: 'I', role: 'r', status: 'interviewing', followUpOn: daysFromToday(3) });
    await create({ company: 'O', role: 'r', status: 'offer', followUpOn: daysFromToday(2) });
    await create({ company: 'R', role: 'r', status: 'rejected' });
    await create({ company: 'Far', role: 'r', status: 'applied', followUpOn: daysFromToday(30) });

    const { data } = (await request(app).get(`${base}/stats`).set(auth).expect(200)).body;

    expect(data.total).toBe(7);
    expect(data.byStatus).toEqual({ wishlist: 1, applied: 3, interviewing: 1, offer: 1, rejected: 1, withdrawn: 0 });
    // 6 submitted (all but wishlist), 3 responded (interviewing + offer + rejected).
    expect(data.responseRate).toBe(50);
    expect(data.overdueFollowUps).toBe(1);
    // Offers are no longer pending, and "Far" is outside the 7-day window.
    expect(data.upcomingFollowUps.map((a) => a.company)).toEqual(['A2', 'W', 'I']);
  });

  it('only counts the current user\'s data', async () => {
    const other = await registerUser();
    await create({ company: 'x', role: 'y' }, other.auth);
    const res = await request(app).get(`${base}/stats`).set(auth);
    expect(res.body.data.total).toBe(0);
  });
});
