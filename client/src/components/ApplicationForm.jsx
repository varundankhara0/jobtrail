import { useState } from 'react';
import { toFieldErrors } from '../api/client.js';
import { STATUSES, WORK_MODES } from '../constants.js';
import { validateApplication } from '../utils/validation.js';
import Alert from './Alert.jsx';
import FormField from './FormField.jsx';

const EMPTY_APPLICATION = {
  company: '',
  role: '',
  status: 'applied',
  location: '',
  workMode: 'onsite',
  jobUrl: '',
  appliedOn: '',
  followUpOn: '',
  notes: '',
};

/** Form values -> API body: trims text and turns empty dates into null (cleared). */
function toPayload(values) {
  return {
    company: values.company.trim(),
    role: values.role.trim(),
    status: values.status,
    location: values.location.trim(),
    workMode: values.workMode,
    jobUrl: values.jobUrl.trim(),
    appliedOn: values.appliedOn || null,
    followUpOn: values.followUpOn || null,
    notes: values.notes.trim(),
  };
}

/**
 * Create/edit form. `onSubmit(payload)` should return a promise; if it rejects
 * with an ApiError, its message and field errors are shown on the form.
 */
export default function ApplicationForm({ initialValues = EMPTY_APPLICATION, onSubmit, onCancel, submitLabel = 'Save' }) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    // Clear a field's error as soon as the user edits it.
    setErrors((current) => {
      if (!current[name]) return current;
      const rest = { ...current };
      delete rest[name];
      return rest;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateApplication(values);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) {
      setFormError('Please fix the highlighted fields.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(toPayload(values));
    } catch (err) {
      setErrors(toFieldErrors(err));
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const bind = (name) => ({ name, value: values[name], onChange: handleChange });

  return (
    <form className="card form" onSubmit={handleSubmit} noValidate>
      <Alert>{formError}</Alert>

      <div className="form-grid">
        <FormField id="company" label="Company" error={errors.company} required>
          {(props) => <input {...props} {...bind('company')} maxLength={100} autoComplete="organization" />}
        </FormField>

        <FormField id="role" label="Role" error={errors.role} required>
          {(props) => <input {...props} {...bind('role')} maxLength={100} autoComplete="organization-title" />}
        </FormField>

        <FormField id="status" label="Status" error={errors.status}>
          {(props) => (
            <select {...props} {...bind('status')}>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField id="workMode" label="Work mode" error={errors.workMode}>
          {(props) => (
            <select {...props} {...bind('workMode')}>
              {WORK_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField id="location" label="Location" error={errors.location}>
          {(props) => <input {...props} {...bind('location')} maxLength={100} placeholder="e.g. Bengaluru" />}
        </FormField>

        <FormField id="jobUrl" label="Job posting link" error={errors.jobUrl}>
          {(props) => <input {...props} {...bind('jobUrl')} type="url" placeholder="https://..." />}
        </FormField>

        <FormField id="appliedOn" label="Applied on" error={errors.appliedOn}>
          {(props) => <input {...props} {...bind('appliedOn')} type="date" />}
        </FormField>

        <FormField id="followUpOn" label="Follow up on" error={errors.followUpOn} hint="Shown on your dashboard when it is due.">
          {(props) => <input {...props} {...bind('followUpOn')} type="date" />}
        </FormField>
      </div>

      <FormField id="notes" label="Notes" error={errors.notes} hint={`${values.notes.length}/2000`}>
        {(props) => <textarea {...props} {...bind('notes')} rows={5} maxLength={2000} />}
      </FormField>

      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
