import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

// Messages "sent" while running tests are kept here so tests can read them.
export const testOutbox = [];

const transporter = env.smtp.host
  ? nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    })
  : null;

export const isEmailConfigured = Boolean(transporter);

/**
 * Sends an email through SMTP. Without SMTP settings (development), the message
 * is printed to the console instead. In production SMTP is required.
 */
export async function sendMail({ to, subject, text, html }) {
  if (env.isTest) {
    testOutbox.push({ to, subject, text });
    return;
  }

  if (!transporter) {
    if (env.isProduction) throw new Error('SMTP is not configured');
    console.log(`\n[mail] To: ${to}\n[mail] Subject: ${subject}\n${text}\n`);
    return;
  }

  await transporter.sendMail({ from: env.mailFrom, to, subject, text, html });
}
