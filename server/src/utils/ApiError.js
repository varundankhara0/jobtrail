/**
 * An error with an HTTP status code. Anything thrown inside a route as an ApiError
 * is turned into a JSON error response by the central error handler.
 */
export class ApiError extends Error {
  /**
   * @param {number} statusCode HTTP status
   * @param {string} message human-readable message shown to the user
   * @param {Array} [details] per-field problems: [{ field, message }]
   * @param {string} [code] machine-readable reason the client can branch on
   */
  constructor(statusCode, message, details, code) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
    this.code = code;
  }

  static badRequest(message = 'Bad request', details) {
    return new ApiError(400, message, details);
  }

  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, message);
  }

  static forbidden(message = 'Forbidden', code) {
    return new ApiError(403, message, undefined, code);
  }

  static tooManyRequests(message = 'Too many requests', code) {
    return new ApiError(429, message, undefined, code);
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, message);
  }

  static conflict(message = 'Conflict') {
    return new ApiError(409, message);
  }
}
