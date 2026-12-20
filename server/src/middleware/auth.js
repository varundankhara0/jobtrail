import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Requires a valid "Authorization: Bearer <token>" header and attaches the
 * matching user to req.user. Express 5 forwards thrown errors to the error handler.
 */
export async function requireAuth(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw ApiError.unauthorized();
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw ApiError.unauthorized('User no longer exists');
  }
  // Tokens are only issued after verification; this guards against old tokens.
  if (!user.isVerified) {
    throw ApiError.forbidden('Please verify your email', 'EMAIL_NOT_VERIFIED');
  }

  req.user = user;
  next();
}
