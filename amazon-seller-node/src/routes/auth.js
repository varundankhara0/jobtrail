import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { endSession, requireAuth, startSession } from '../middleware/auth.js';
import { checkLogin } from '../services/accountService.js';
import { storeInfo } from '../store/index.js';
import { ApiError } from '../utils/ApiError.js';
import { validate } from '../utils/validate.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many failed logins. Try again in 15 minutes')),
});

const loginRules = {
  email: { type: 'string', label: 'Email', required: true, max: 200 },
  password: { type: 'string', label: 'Password', required: true, max: 72 },
};

router.post('/login', loginLimiter, async (req, res) => {
  const { email } = validate(req.body, loginRules);
  // The password is read untouched: trimming could change it.
  const user = await checkLogin(email, String(req.body.password));
  if (!user) throw new ApiError(401, 'Wrong email or password');
  startSession(res, user);
  res.json({ user: { name: user.name, email: user.email } });
});

router.post('/logout', (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: { name: req.user.name, email: req.user.email }, storage: storeInfo.mode });
});

export default router;
