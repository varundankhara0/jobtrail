// Pipeline stages of a job application, in the order they usually happen.
export const STATUSES = ['wishlist', 'applied', 'interviewing', 'offer', 'rejected', 'withdrawn'];

// Statuses where the user is still waiting on (or working towards) an outcome.
export const ACTIVE_STATUSES = ['wishlist', 'applied', 'interviewing'];

export const WORK_MODES = ['onsite', 'hybrid', 'remote'];

export const SORT_OPTIONS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  updated: { updatedAt: -1, _id: -1 },
  company: { company: 1, _id: 1 },
};
