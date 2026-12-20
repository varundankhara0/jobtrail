import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { applicationsApi } from '../api/applications.js';
import Alert from '../components/Alert.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Spinner from '../components/Spinner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { WORK_MODE_LABELS } from '../constants.js';
import { useToast } from '../context/ToastContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { formatDate, formatDateTime } from '../utils/format.js';

export default function ApplicationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const { data: app, error, loading } = useApi((signal) => applicationsApi.get(id, signal), [id]);

  async function handleDelete() {
    if (!window.confirm(`Delete your application to ${app.company}? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await applicationsApi.remove(app.id);
      toast.show(`Deleted ${app.company}`);
      navigate('/applications', { replace: true });
    } catch (err) {
      toast.show(`Could not delete: ${err.message}`, 'error');
      setDeleting(false);
    }
  }

  if (loading) return <Spinner label="Loading application" />;

  if (error) {
    // 400 = malformed id in the URL, 404 = missing or someone else's application.
    return error.status === 404 || error.status === 400 ? (
      <EmptyState
        title="Application not found"
        action={
          <Link to="/applications" className="btn btn-secondary">
            Back to applications
          </Link>
        }
      >
        It may have been deleted, or the link is wrong.
      </EmptyState>
    ) : (
      <Alert>{error.message}</Alert>
    );
  }

  const details = [
    ['Location', app.location || '-'],
    ['Work mode', WORK_MODE_LABELS[app.workMode]],
    ['Applied on', formatDate(app.appliedOn)],
    ['Follow up on', formatDate(app.followUpOn)],
    ['Added', formatDateTime(app.createdAt)],
    ['Last updated', formatDateTime(app.updatedAt)],
  ];

  return (
    <>
      <Link to="/applications" className="back-link">
        &larr; All applications
      </Link>
      <div className="page-header">
        <div>
          <h1>{app.company}</h1>
          <p className="detail-role">
            {app.role} <StatusBadge status={app.status} />
          </p>
        </div>
        <div className="actions">
          <Link to={`/applications/${app.id}/edit`} className="btn btn-secondary">
            Edit
          </Link>
          <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </div>

      <div className="detail-grid">
        <section className="card">
          <h2>Details</h2>
          <dl className="detail-list">
            {details.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            <div>
              <dt>Job posting</dt>
              <dd>
                {app.jobUrl ? (
                  <a href={app.jobUrl} target="_blank" rel="noopener noreferrer">
                    Open link
                  </a>
                ) : (
                  '-'
                )}
              </dd>
            </div>
          </dl>
          <h3>Notes</h3>
          <p className="notes">{app.notes || <span className="muted">No notes yet.</span>}</p>
        </section>

        <section className="card">
          <h2>Status history</h2>
          <ol className="timeline">
            {[...app.statusHistory].reverse().map((entry) => (
              <li key={`${entry.status}-${entry.changedAt}`}>
                <StatusBadge status={entry.status} />
                <span className="muted">{formatDateTime(entry.changedAt)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
