import { Link, useNavigate } from 'react-router';
import { applicationsApi } from '../api/applications.js';
import ApplicationForm from '../components/ApplicationForm.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function NewApplicationPage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function handleSubmit(payload) {
    const created = await applicationsApi.create(payload);
    toast.show(`Added ${created.company}`);
    navigate(`/applications/${created.id}`);
  }

  return (
    <>
      <Link to="/applications" className="back-link">
        &larr; All applications
      </Link>
      <div className="page-header">
        <h1>Add application</h1>
      </div>
      <ApplicationForm onSubmit={handleSubmit} onCancel={() => navigate('/applications')} submitLabel="Add application" />
    </>
  );
}
