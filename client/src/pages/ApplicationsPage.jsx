import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { applicationsApi } from '../api/applications.js';
import Alert from '../components/Alert.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import { ACTIVE_STATUSES, PAGE_SIZE, SORT_OPTIONS, STATUS_LABELS, STATUSES, WORK_MODE_LABELS } from '../constants.js';
import { useToast } from '../context/ToastContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { formatDate, isPastDate } from '../utils/format.js';

const SEARCH_DELAY_MS = 300;
// Parameters equal to their default are left out of the URL to keep it short.
const DEFAULTS = { status: '', search: '', sort: 'newest', page: '1' };

export default function ApplicationsPage() {
  const toast = useToast();
  // Filters live in the URL, so they survive a refresh and work with Back/Forward.
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? '';
  const search = searchParams.get('search') ?? '';
  const sort = searchParams.get('sort') ?? 'newest';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(search);
  const searchTimer = useRef(null);
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  const { data, error, loading, setData, reload } = useApi(
    (signal) => applicationsApi.list({ status, search, sort, page, limit: PAGE_SIZE }, signal),
    [status, search, sort, page],
  );

  const updateParams = useCallback(
    (changes) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(changes)) {
            if (String(value) === DEFAULTS[key]) next.delete(key);
            else next.set(key, String(value));
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  function handleSearchChange(event) {
    const { value } = event.target;
    setSearchInput(value);
    // Wait until the user stops typing before querying the API.
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => updateParams({ search: value.trim(), page: 1 }), SEARCH_DELAY_MS);
  }

  function clearFilters() {
    clearTimeout(searchTimer.current);
    setSearchInput('');
    setSearchParams({}, { replace: true });
  }

  const replaceItem = (updated) =>
    setData((current) => ({ ...current, data: current.data.map((a) => (a.id === updated.id ? updated : a)) }));

  async function changeStatus(application, nextStatus) {
    // Optimistic update: show the new status at once, roll back if the API refuses.
    replaceItem({ ...application, status: nextStatus });
    try {
      replaceItem(await applicationsApi.update(application.id, { status: nextStatus }));
      toast.show(`${application.company} moved to ${STATUS_LABELS[nextStatus]}`);
    } catch (err) {
      replaceItem(application);
      toast.show(`Could not update status: ${err.message}`, 'error');
    }
  }

  const hasFilters = Boolean(status || search);
  const items = data?.data ?? [];
  const total = data?.pagination.total ?? 0;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Applications</h1>
          <p className="muted">{data ? `${total} application${total === 1 ? '' : 's'}` : '\u00a0'}</p>
        </div>
        <Link to="/applications/new" className="btn btn-primary">
          + Add application
        </Link>
      </div>

      <div className="card toolbar">
        <input
          type="search"
          className="toolbar-search"
          placeholder="Search company, role or location"
          aria-label="Search applications"
          value={searchInput}
          onChange={handleSearchChange}
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => updateParams({ status: e.target.value, page: 1 })}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select aria-label="Sort by" value={sort} onChange={(e) => updateParams({ sort: e.target.value, page: 1 })}>
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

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

      {loading && !data && <Spinner label="Loading applications" />}

      {data && items.length === 0 && (
        <EmptyState
          title={hasFilters ? 'No matching applications' : 'No applications yet'}
          action={
            hasFilters ? (
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                Clear filters
              </button>
            ) : (
              <Link to="/applications/new" className="btn btn-primary">
                Add your first application
              </Link>
            )
          }
        >
          {hasFilters ? 'Try a different search or status.' : 'Start by adding a job you applied to.'}
        </EmptyState>
      )}

      {items.length > 0 && (
        <div className={loading ? 'card table-card is-loading' : 'card table-card'}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Company / role</th>
                <th scope="col">Status</th>
                <th scope="col">Location</th>
                <th scope="col">Applied</th>
                <th scope="col">Follow up</th>
              </tr>
            </thead>
            <tbody>
              {items.map((app) => {
                const overdue = isPastDate(app.followUpOn) && ACTIVE_STATUSES.includes(app.status);
                return (
                  <tr key={app.id}>
                    <td data-label="Company / role">
                      <Link to={`/applications/${app.id}`} className="row-title">
                        {app.company}
                      </Link>
                      <div className="muted">{app.role}</div>
                    </td>
                    <td data-label="Status">
                      <select
                        className={`status-select status-${app.status}`}
                        aria-label={`Status for ${app.company}`}
                        value={app.status}
                        onChange={(e) => changeStatus(app, e.target.value)}
                      >
                        {STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td data-label="Location">
                      {app.location || '-'}
                      <div className="muted">{WORK_MODE_LABELS[app.workMode]}</div>
                    </td>
                    <td data-label="Applied">{formatDate(app.appliedOn)}</td>
                    <td data-label="Follow up" className={overdue ? 'text-danger' : undefined}>
                      {formatDate(app.followUpOn)}
                      {overdue && <div className="small">Overdue</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <Pagination
          page={data.pagination.page}
          totalPages={data.pagination.totalPages}
          total={total}
          onPageChange={(next) => updateParams({ page: next })}
        />
      )}
    </>
  );
}
