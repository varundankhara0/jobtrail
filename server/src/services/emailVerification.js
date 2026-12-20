import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { sendMail } from './mailer.js';

export const CODE_TTL_MS = 10 * 60 * 1000; // a code is valid for 10 minutes
export const RESEND_COOLDOWN_MS = 60 * 1000; // at most one new code per minute
export const MAX_ATTEMPTS = 5; // wrong guesses allowed per code

/** A random 6-digit code, e.g. "042917" (crypto-secure, leading zeros kept). */
export function generateCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

// Only a keyed hash of the code is stored, so a database leak does not expose
// live codes. HMAC (rather than bcrypt) is fine here because codes expire in
// minutes and wrong guesses are capped at MAX_ATTEMPTS.
function hashCode(code) {
  return createHmac('sha256', env.jwtSecret).update(code).digest('hex');
}

function codesMatch(code, codeHash) {
  const a = Buffer.from(hashCode(code), 'hex');
  const b = Buffer.from(codeHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Seconds until a new code may be sent (0 if one can be sent now). */
export function secondsUntilResend(user, now = Date.now()) {
  const sentAt = user.verification?.sentAt?.getTime();
  if (!sentAt) return 0;
  return Math.max(0, Math.ceil((sentAt + RESEND_COOLDOWN_MS - now) / 1000));
}

/**
 * Creates a new code for `user` (replacing any previous one), saves its hash and
 * emails the code. `user` must have been loaded with `.select('+verification')`.
 */
export async function sendVerificationCode(user) {
  const code = generateCode();
  const now = Date.now();
  user.verification = {
    codeHash: hashCode(code),
    expiresAt: new Date(now + CODE_TTL_MS),
    sentAt: new Date(now),
    attempts: 0,
  };
  await user.save();

  const minutes = CODE_TTL_MS / 60_000;
  await sendMail({
    to: user.email,
    subject: `${code} is your JobTrail verification code`,
    text: `Hi ${user.name},\n\nYour JobTrail verification code is: ${code}\n\nIt expires in ${minutes} minutes. If you did not create a JobTrail account, you can ignore this email.`,
    html: `<p>Hi ${escapeHtml(user.name)},</p><p>Your JobTrail verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It expires in ${minutes} minutes. If you did not create a JobTrail account, you can ignore this email.</p>`,
  });
}

/**
 * Checks `code` against the user's pending code.
 * Returns 'ok', 'invalid', 'expired' or 'locked' (too many wrong attempts).
 * A wrong guess is counted and saved; a correct one does not change the user.
 */
export async function checkVerificationCode(user, code) {
  const pending = user.verification;
  if (!pending) return 'invalid';
  if (pending.attempts >= MAX_ATTEMPTS) return 'locked';
  if (pending.expiresAt.getTime() < Date.now()) return 'expired';

  if (!codesMatch(code, pending.codeHash)) {
    pending.attempts += 1;
    await user.save();
    return pending.attempts >= MAX_ATTEMPTS ? 'locked' : 'invalid';
  }
  return 'ok';
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
