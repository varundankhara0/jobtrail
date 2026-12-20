import { Link, useNavigate, useParams } from 'react-router';
import { applicationsApi } from '../api/applications.js';
import Alert from '../components/Alert.jsx';
import ApplicationForm from '../components/ApplicationForm.jsx';
import Spinner from '../components/Spinner.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { toDateInputValue } from '../utils/format.js';

/** API document -> the string values the form inputs expect. */
function toFormValues(app) {
  return {
    company: app.company,
    role: app.role,
    status: app.status,
    location: app.location ?? '',
    workMode: app.workMode,
    jobUrl: app.jobUrl ?? '',
    appliedOn: toDateInputValue(app.appliedOn),
    followUpOn: toDateInputValue(app.followUpOn),
    notes: app.notes ?? '',
  };
}

export default function EditApplicationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: app, error, loading } = useApi((signal) => applicationsApi.get(id, signal), [id]);

  async function handleSubmit(payload) {
    await applicationsApi.update(id, payload);
    toast.show('Changes saved');
    navigate(`/applications/${id}`);
  }

  return (
    <>
      <Link to={`/applications/${id}`} className="back-link">
        &larr; Back to application
      </Link>
      <div className="page-header">
        <h1>Edit application</h1>
      </div>
      {loading && <Spinner label="Loading application" />}
      {error && <Alert>{error.message}</Alert>}
      {app && (
        <ApplicationForm
          key={app.id}
          initialValues={toFormValues(app)}
          onSubmit={handleSubmit}
          onCancel={() => navigate(`/applications/${id}`)}
          submitLabel="Save changes"
        />
      )}
    </>
  );
}
