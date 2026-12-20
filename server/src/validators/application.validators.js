import { z } from 'zod';
import { SORT_OPTIONS, STATUSES, WORK_MODES } from '../constants.js';

// Accepts "2026-01-31", a full ISO string, '' or null. '' and null clear the date.
const optionalDate = z
  .preprocess(
    (value) => (value === '' ? null : value),
    z.coerce.date({ error: 'Must be a valid date' }).nullable(),
  )
  .optional();

// Only http(s) links are allowed so a stored URL can never become a javascript: link.
const jobUrl = z
  .union([
    z.literal(''),
    z.url({ protocol: /^https?$/, error: 'Job URL must be a valid http(s) URL' }).max(500),
  ])
  .optional();

const applicationFields = {
  company: z
    .string('Company is required')
    .trim()
    .min(1, 'Company is required')
    .max(100, 'Company must be at most 100 characters'),
  role: z
    .string('Role is required')
    .trim()
    .min(1, 'Role is required')
    .max(100, 'Role must be at most 100 characters'),
  status: z.enum(STATUSES, `Status must be one of: ${STATUSES.join(', ')}`).optional(),
  location: z.string().trim().max(100, 'Location must be at most 100 characters').optional(),
  workMode: z.enum(WORK_MODES, `Work mode must be one of: ${WORK_MODES.join(', ')}`).optional(),
  jobUrl,
  appliedOn: optionalDate,
  followUpOn: optionalDate,
  notes: z.string().max(2000, 'Notes must be at most 2000 characters').optional(),
};

export const createApplicationSchema = z.strictObject(applicationFields);

export const updateApplicationSchema = z
  .strictObject(applicationFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Provide at least one field to update');

export const listQuerySchema = z.object({
  status: z.enum(STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(Object.keys(SORT_OPTIONS)).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
