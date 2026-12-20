import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import {
  checkVerificationCode,
  secondsUntilResend,
  sendVerificationCode,
} from '../services/emailVerification.js';
import { ApiError } from '../utils/ApiError.js';

function signToken(user) {
  return jwt.sign({ sub: user.id }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

// Sends a code, but turns a mail failure into a clear error. The account is
// kept, so the user can ask for a new code with "Resend code".
async function sendCodeOrFail(user) {
  try {
    await sendVerificationCode(user);
  } catch (err) {
    console.error('Could not send verification email:', err.message);
    throw new ApiError(502, 'We could not send the verification email. Please try "Resend code" in a moment.');
  }
}

export async function register(req, res) {
  const { name, email, password } = req.valid.body;

  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const user = await User.create({ name, email, password });
  await sendCodeOrFail(user);

  // No token yet: the account must be verified with the emailed code first.
  res.status(201).json({ data: { email: user.email, verificationRequired: true } });
}

export async function verifyEmail(req, res) {
  const { email, code } = req.valid.body;
  const user = await User.findOne({ email }).select('+verification');

  // Unknown and already-verified emails get the same answer as a wrong code.
  const result = user && !user.isVerified ? await checkVerificationCode(user, code) : 'invalid';

  if (result === 'locked') {
    throw ApiError.tooManyRequests('Too many wrong attempts. Request a new code.', 'CODE_LOCKED');
  }
  if (result === 'expired') {
    throw ApiError.badRequest('This code has expired. Request a new code.');
  }
  if (result !== 'ok') {
    throw ApiError.badRequest('Invalid verification code');
  }

  user.isVerified = true;
  user.verification = undefined;
  await user.save();

  res.json({ data: { user, token: signToken(user) } });
}

export async function resendCode(req, res) {
  const { email } = req.valid.body;
  const user = await User.findOne({ email }).select('+verification');

  if (user && !user.isVerified) {
    const wait = secondsUntilResend(user);
    if (wait > 0) {
      throw ApiError.tooManyRequests(`Please wait ${wait} seconds before requesting a new code.`, 'RESEND_COOLDOWN');
    }
    await sendCodeOrFail(user);
  }

  // Same reply whether or not the email belongs to an unverified account,
  // so this endpoint can't be used to discover registered emails.
  res.json({ data: { message: 'If that account is waiting for verification, a new code has been sent.' } });
}

export async function login(req, res) {
  const { email, password } = req.valid.body;

  const user = await User.findOne({ email }).select('+password +verification');
  // Same message for unknown email and wrong password, so the response
  // does not reveal which emails are registered.
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (!user.isVerified) {
    // Correct password but unverified: send a fresh code (unless one was just
    // sent) and tell the client to show the verification screen.
    if (secondsUntilResend(user) === 0) await sendCodeOrFail(user);
    throw ApiError.forbidden('Please verify your email. We sent a code to your inbox.', 'EMAIL_NOT_VERIFIED');
  }

  res.json({ data: { user, token: signToken(user) } });
}

export function getCurrentUser(req, res) {
  res.json({ data: { user: req.user } });
}
