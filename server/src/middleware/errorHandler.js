import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Turns every error into the same JSON shape:
 *   { "error": { "message": "...", "details": [{ "field": "...", "message": "..." }] } }
 */
// Express recognises error handlers by their four arguments, so `_next` must stay.
export function errorHandler(err, _req, res, _next) {
  let status = err.statusCode || 500;
  let { message, details } = err;
  const code = err instanceof ApiError ? err.code : undefined;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = 'Validation failed';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    message = 'A record with that value already exists';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large';
  } else if (!(err instanceof ApiError) && status < 500) {
    // Errors from other middleware that already carry a client status.
    message = err.expose ? message : 'Bad request';
  }

  if (status >= 500) {
    if (!env.isTest) console.error(err);
    message = env.isProduction ? 'Internal server error' : message;
  }

  res.status(status).json({ error: { message, ...(code && { code }), ...(details && { details }) } });
}
