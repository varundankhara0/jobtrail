import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toFieldErrors } from '../api/client.js';
import Alert from '../components/Alert.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import FormField from '../components/FormField.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { validateRegistration } from '../utils/validation.js';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => setValues((v) => ({ ...v, [e.target.name]: e.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateRegistration(values);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      const { email } = await register({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      navigate('/verify-email', { state: { email } });
    } catch (err) {
      setErrors(toFieldErrors(err));
      setFormError(err.message);
      setSubmitting(false);
    }
  }

  const input = (name, type, autoComplete) => (props) => (
    <input {...props} name={name} type={type} autoComplete={autoComplete} value={values[name]} onChange={handleChange} />
  );

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Track every application from wishlist to offer."
      footer={
        <>
          Already have an account? <Link to="/login">Log in</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="stack" noValidate>
        <Alert>{formError}</Alert>
        <FormField id="name" label="Name" error={errors.name}>
          {input('name', 'text', 'name')}
        </FormField>
        <FormField id="email" label="Email" error={errors.email}>
          {input('email', 'email', 'email')}
        </FormField>
        <FormField
          id="password"
          label="Password"
          error={errors.password}
          hint="At least 8 characters, with a letter and a number."
        >
          {input('password', 'password', 'new-password')}
        </FormField>
        <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword}>
          {input('confirmPassword', 'password', 'new-password')}
        </FormField>
        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
}
