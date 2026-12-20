// Client-side checks that mirror the API's rules (server/src/validators), so most
// mistakes are shown instantly. The API always validates again.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegistration({ name, email, password, confirmPassword }) {
  const errors = {};
  if (name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
  if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (password.length > 72) errors.password = 'Password must be at most 72 characters';
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must contain a letter and a number';
  }
  if (confirmPassword !== password) errors.confirmPassword = 'Passwords do not match';
  return errors;
}

function isHttpUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function validateApplication(values) {
  const errors = {};
  const company = values.company.trim();
  const role = values.role.trim();

  if (!company) errors.company = 'Company is required';
  else if (company.length > 100) errors.company = 'Company must be at most 100 characters';

  if (!role) errors.role = 'Role is required';
  else if (role.length > 100) errors.role = 'Role must be at most 100 characters';

  if (values.location.trim().length > 100) errors.location = 'Location must be at most 100 characters';

  const jobUrl = values.jobUrl.trim();
  if (jobUrl && !isHttpUrl(jobUrl)) errors.jobUrl = 'Enter a full link starting with http:// or https://';

  // Dates are "YYYY-MM-DD" strings, which compare correctly as text.
  if (values.appliedOn && values.followUpOn && values.followUpOn < values.appliedOn) {
    errors.followUpOn = 'Follow-up date cannot be before the applied date';
  }

  if (values.notes.length > 2000) errors.notes = 'Notes must be at most 2000 characters';

  return errors;
}
