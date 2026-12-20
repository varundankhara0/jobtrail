import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { authApi } from '../api/auth.js';
import Alert from '../components/Alert.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import FormField from '../components/FormField.jsx';
import { useAuth } from '../context/AuthContext.jsx';

// Matches the API's cooldown between codes (RESEND_COOLDOWN_MS on the server).
const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Step 2 of signup: enter the 6-digit code that was emailed. On success the
 * user is logged in, and PublicOnlyRoute sends them on to the app.
 */
export default function VerifyEmailPage() {
  const { verifyEmail } = useAuth();
  const location = useLocation();
  // Arriving from register/login, the email is passed in navigation state.
  const knownEmail = location.state?.email ?? '';
  const [email, setEmail] = useState(knownEmail);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(knownEmail ? `We sent a 6-digit code to ${knownEmail}.` : '');
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(knownEmail ? RESEND_COOLDOWN_SECONDS : 0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim()) {
      setError('Enter the email you signed up with.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await verifyEmail(email.trim(), code);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (!email.trim()) {
      setError('Enter the email you signed up with.');
      return;
    }
    setError('');
    try {
      await authApi.resendCode(email.trim());
      setNotice(`If ${email.trim()} is waiting for verification, a new code is on its way.`);
      setCode('');
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AuthLayout
      title="Verify your email"
      subtitle="Enter the code we emailed you to activate your account."
      footer={
        <>
          Wrong account? <Link to="/login">Back to log in</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="stack" noValidate>
        <Alert>{error}</Alert>
        {notice && !error && <Alert variant="info">{notice}</Alert>}

        {!knownEmail && (
          <FormField id="email" label="Email">
            {(props) => (
              <input {...props} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </FormField>
        )}

        <FormField id="code" label="Verification code" hint="The code expires after 10 minutes.">
          {(props) => (
            <input
              {...props}
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              // Keep digits only, so pasting "123 456" also works.
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          )}
        </FormField>

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Verifying...' : 'Verify and continue'}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={handleResend} disabled={cooldown > 0}>
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
      </form>
    </AuthLayout>
  );
}
