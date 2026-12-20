import { Router } from 'express';
import { getCurrentUser, login, register, resendCode, verifyEmail } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, registerSchema, resendCodeSchema, verifyEmailSchema } from '../validators/auth.validators.js';

const router = Router();

router.post('/register', validate(registerSchema), register);
router.post('/verify-email', validate(verifyEmailSchema), verifyEmail);
router.post('/resend-code', validate(resendCodeSchema), resendCode);
router.post('/login', validate(loginSchema), login);
router.get('/me', requireAuth, getCurrentUser);

export default router;
