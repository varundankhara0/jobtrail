import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const COOKIE = 'seller_session';
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: env.cookieSecure, path: '/' };

export function startSession(res, user) {
  const token = jwt.sign({ sub: user._id, email: user.email, name: user.name }, env.jwtSecret, {
    expiresIn: `${env.jwtHours}h`,
  });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: env.jwtHours * 3_600_000 });
}

export const endSession = (res) => res.clearCookie(COOKIE, cookieOptions);

export function readSession(req) {
  try {
    return jwt.verify(req.cookies?.[COOKIE] ?? '', env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

/** For /api routes: answers 401 when not logged in. */
export function requireAuth(req, _res, next) {
  req.user = readSession(req);
  if (!req.user) throw new ApiError(401, 'Please log in');
  next();
}

/** For pages: sends the visitor to the login page. */
export function requirePageAuth(req, res, next) {
  if (readSession(req)) return next();
  return res.redirect('/login');
}
