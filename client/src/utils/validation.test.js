import { describe, expect, it } from 'vitest';
import { validateApplication, validateRegistration } from './validation.js';

const validApplication = {
  company: 'Acme',
  role: 'Intern',
  status: 'applied',
  location: '',
  workMode: 'onsite',
  jobUrl: '',
  appliedOn: '',
  followUpOn: '',
  notes: '',
};

describe('validateApplication', () => {
  it('accepts a minimal valid application', () => {
    expect(validateApplication(validApplication)).toEqual({});
  });

  it('requires company and role (whitespace does not count)', () => {
    const errors = validateApplication({ ...validApplication, company: '   ', role: '' });
    expect(errors).toEqual({ company: 'Company is required', role: 'Role is required' });
  });

  it.each(['not a url', 'javascript:alert(1)', 'ftp://example.com'])('rejects job link %s', (jobUrl) => {
    expect(validateApplication({ ...validApplication, jobUrl }).jobUrl).toBeDefined();
  });

  it('accepts http and https links', () => {
    expect(validateApplication({ ...validApplication, jobUrl: 'https://example.com/job' })).toEqual({});
    expect(validateApplication({ ...validApplication, jobUrl: 'http://example.com' })).toEqual({});
  });

  it('rejects a follow-up date before the applied date', () => {
    const errors = validateApplication({ ...validApplication, appliedOn: '2026-12-10', followUpOn: '2026-12-01' });
    expect(errors.followUpOn).toMatch(/cannot be before/);
  });

  it('enforces length limits', () => {
    const errors = validateApplication({ ...validApplication, company: 'x'.repeat(101), notes: 'x'.repeat(2001) });
    expect(Object.keys(errors)).toEqual(['company', 'notes']);
  });
});

describe('validateRegistration', () => {
  const valid = { name: 'Ada', email: 'ada@example.com', password: 'Password1', confirmPassword: 'Password1' };

  it('accepts valid details', () => {
    expect(validateRegistration(valid)).toEqual({});
  });

  it('checks every field', () => {
    const errors = validateRegistration({ name: 'A', email: 'nope', password: 'short', confirmPassword: 'x' });
    expect(Object.keys(errors).sort()).toEqual(['confirmPassword', 'email', 'name', 'password']);
  });

  it('requires a letter and a number in the password', () => {
    const lettersOnly = validateRegistration({ ...valid, password: 'abcdefgh', confirmPassword: 'abcdefgh' });
    expect(lettersOnly.password).toMatch(/letter and a number/);
  });
});
