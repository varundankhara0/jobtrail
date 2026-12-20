// Keep in sync with server/src/constants.js.
export const STATUSES = [
  { value: 'wishlist', label: 'Wishlist' },
  { value: 'applied', label: 'Applied' },
  { value: 'interviewing', label: 'Interviewing' },
  { value: 'offer', label: 'Offer' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

export const STATUS_LABELS = Object.fromEntries(STATUSES.map((s) => [s.value, s.label]));

export const WORK_MODES = [
  { value: 'onsite', label: 'On-site' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'remote', label: 'Remote' },
];

export const WORK_MODE_LABELS = Object.fromEntries(WORK_MODES.map((m) => [m.value, m.label]));

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'company', label: 'Company (A-Z)' },
];

export const PAGE_SIZE = 10;

// Statuses that are still waiting on an outcome; only these can have an overdue follow-up.
export const ACTIVE_STATUSES = ['wishlist', 'applied', 'interviewing'];
