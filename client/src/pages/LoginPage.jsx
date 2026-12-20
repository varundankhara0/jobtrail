import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import Alert from '../components/Alert.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import FormField from '../components/FormField.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { redirectTargetFrom } from '../utils/navigation.js';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);


  const handleChange = (e) => setValues((v) => ({ ...v, [e.target.name]: e.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (!values.email.trim() || !values.password) {
      setError('Enter your email and password.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await login(values.email.trim(), values.password);
      navigate(redirectTargetFrom(location), { replace: true });
    } catch (err) {
      if (err.code === 'EMAIL_NOT_VERIFIED') {
        // The API has emailed a fresh code; keep where the user was heading.
        navigate('/verify-email', { state: { email: values.email.trim(), from: location.state?.from } });
        return;
      }
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to keep track of your job applications."
      footer={
        <>
          New here? <Link to="/register">Create an account</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="stack" noValidate>
        <Alert>{error}</Alert>
        <FormField id="email" label="Email">
          {(props) => (
            <input {...props} name="email" type="email" autoComplete="email" value={values.email} onChange={handleChange} />
          )}
        </FormField>
        <FormField id="password" label="Password">
          {(props) => (
            <input
              {...props}
              name="password"
              type="password"
              autoComplete="current-password"
              value={values.password}
              onChange={handleChange}
            />
          )}
        </FormField>
        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Logging in...' : 'Log in'}
        </button>
      </form>
      <p className="demo-hint muted">
        Demo account (after <code>npm run seed</code>): demo@jobtrail.dev / Demo@12345
      </p>
    </AuthLayout>
  );
}
