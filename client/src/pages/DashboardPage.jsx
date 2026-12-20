import { Link } from 'react-router';
import { applicationsApi } from '../api/applications.js';
import Alert from '../components/Alert.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Spinner from '../components/Spinner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { STATUSES } from '../constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { formatDate } from '../utils/format.js';

function StatCard({ label, value, hint }) {
  return (
    <div className="card stat-card">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {hint && <span className="stat-hint muted">{hint}</span>}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data: stats, error, loading, reload } = useApi((signal) => applicationsApi.stats(signal), []);
  const firstName = user.name.split(' ')[0];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Hi, {firstName}</h1>
          <p className="muted">Here&apos;s where your job search stands.</p>
        </div>
        <Link to="/applications/new" className="btn btn-primary">
          + Add application
        </Link>
      </div>

      {loading && !stats && <Spinner label="Loading your stats" />}
      {error && (
        <Alert
          action={
            <button type="button" className="btn btn-sm btn-secondary" onClick={reload}>
              Retry
            </button>
          }
        >
          {error.message}
        </Alert>
      )}

      {stats && stats.total === 0 && (
        <EmptyState
          title="No applications yet"
          action={
            <Link to="/applications/new" className="btn btn-primary">
              Add your first application
            </Link>
          }
        >
          Add the jobs you have applied to (or want to apply to) and JobTrail will keep track of statuses and
          follow-ups.
        </EmptyState>
      )}

      {stats && stats.total > 0 && (
        <>
          {stats.overdueFollowUps > 0 && (
            <Alert variant="warning">
              You have {stats.overdueFollowUps} overdue follow-up{stats.overdueFollowUps === 1 ? '' : 's'}. They are
              marked in red on the <Link to="/applications">applications</Link> page.
            </Alert>
          )}

          <section className="stat-grid" aria-label="Summary">
            <StatCard label="Total applications" value={stats.total} />
            <StatCard label="Interviewing" value={stats.byStatus.interviewing} />
            <StatCard label="Offers" value={stats.byStatus.offer} />
            <StatCard
              label="Response rate"
              value={`${stats.responseRate}%`}
              hint="Submitted applications that got an interview, offer or rejection"
            />
          </section>

          <div className="dashboard-grid">
            <section className="card">
              <h2>Pipeline</h2>
              <ul className="pipeline">
                {STATUSES.map(({ value, label }) => {
                  const count = stats.byStatus[value];
                  const percent = Math.round((count / stats.total) * 100);
                  return (
                    <li key={value}>
                      <Link to={`/applications?status=${value}`} className="pipeline-row">
                        <span className="pipeline-label">{label}</span>
                        <span className="pipeline-bar" aria-hidden="true">
                          <span className={`pipeline-fill fill-${value}`} style={{ width: `${percent}%` }} />
                        </span>
                        <span className="pipeline-count">{count}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="card">
              <h2>Follow-ups this week</h2>
              {stats.upcomingFollowUps.length === 0 ? (
                <p className="muted">Nothing due in the next 7 days.</p>
              ) : (
                <ul className="follow-up-list">
                  {stats.upcomingFollowUps.map((app) => (
                    <li key={app.id}>
                      <Link to={`/applications/${app.id}`} className="follow-up-link">
                        <strong>{app.company}</strong>
                        <span className="muted">{app.role}</span>
                      </Link>
                      <div className="follow-up-meta">
                        <StatusBadge status={app.status} />
                        <span className="muted">{formatDate(app.followUpOn)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
