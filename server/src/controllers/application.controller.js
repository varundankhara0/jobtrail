import { ACTIVE_STATUSES, SORT_OPTIONS, STATUSES } from '../constants.js';
import { Application } from '../models/Application.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex } from '../utils/escapeRegex.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Every lookup includes the owner, so a user can never read or change another
// user's application. A foreign id gets the same 404 as a missing one.
async function findOwnedOr404(id, ownerId) {
  const application = await Application.findOne({ _id: id, owner: ownerId });
  if (!application) throw ApiError.notFound('Application not found');
  return application;
}

export async function listApplications(req, res) {
  const { status, search, sort, page, limit } = req.valid.query;

  const filter = { owner: req.user._id };
  if (status) filter.status = status;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ company: pattern }, { role: pattern }, { location: pattern }];
  }

  const [items, total] = await Promise.all([
    Application.find(filter)
      .sort(SORT_OPTIONS[sort])
      .skip((page - 1) * limit)
      .limit(limit),
    Application.countDocuments(filter),
  ]);

  res.json({
    data: items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
}

export async function getApplication(req, res) {
  const application = await findOwnedOr404(req.params.id, req.user._id);
  res.json({ data: application });
}

export async function createApplication(req, res) {
  const application = await Application.create({ ...req.valid.body, owner: req.user._id });
  res.status(201).json({ data: application });
}

export async function updateApplication(req, res) {
  const application = await findOwnedOr404(req.params.id, req.user._id);
  // set() + save() (instead of findOneAndUpdate) runs schema validation and the
  // pre-save hook that records status changes.
  application.set(req.valid.body);
  await application.save();
  res.json({ data: application });
}

export async function deleteApplication(req, res) {
  const { deletedCount } = await Application.deleteOne({ _id: req.params.id, owner: req.user._id });
  if (deletedCount === 0) throw ApiError.notFound('Application not found');
  res.status(204).end();
}

export async function getStats(req, res) {
  const owner = req.user._id;
  // Follow-up dates are calendar dates stored at UTC midnight, so "today" is a UTC day too.
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const endOfWeek = new Date(startOfToday.getTime() + 7 * DAY_MS);
  const pending = { owner, status: { $in: ACTIVE_STATUSES } };

  const [grouped, upcomingFollowUps, overdueFollowUps] = await Promise.all([
    Application.aggregate([{ $match: { owner } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Application.find({ ...pending, followUpOn: { $gte: startOfToday, $lt: endOfWeek } })
      .sort({ followUpOn: 1 })
      .limit(5),
    Application.countDocuments({ ...pending, followUpOn: { $lt: startOfToday } }),
  ]);

  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const { _id, count } of grouped) byStatus[_id] = count;

  const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  // Wishlist items were never sent, so they don't count towards the response rate.
  const submitted = total - byStatus.wishlist;
  const responded = byStatus.interviewing + byStatus.offer + byStatus.rejected;
  const responseRate = submitted > 0 ? Math.round((responded / submitted) * 100) : 0;

  res.json({
    data: { total, byStatus, responseRate, overdueFollowUps, upcomingFollowUps },
  });
}
