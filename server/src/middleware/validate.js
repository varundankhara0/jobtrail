import { ApiError } from '../utils/ApiError.js';

/**
 * Validates req[source] against a Zod schema. On success the parsed (trimmed,
 * coerced, defaulted) data is stored on req.valid[source]; controllers read only
 * from there, never from the raw request.
 */
export const validate =
  (schema, source = 'body') =>
  (req, _res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || null,
        message: issue.message,
      }));
      return next(ApiError.badRequest('Validation failed', details));
    }
    req.valid = { ...req.valid, [source]: result.data };
    return next();
  };

const OBJECT_ID = /^[a-f\d]{24}$/i;

export function validateObjectId(req, _res, next) {
  if (!OBJECT_ID.test(req.params.id)) {
    return next(ApiError.badRequest('Invalid id'));
  }
  return next();
}
