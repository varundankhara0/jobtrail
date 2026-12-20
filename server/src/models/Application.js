import mongoose from 'mongoose';
import { STATUSES, WORK_MODES } from '../constants.js';

const statusChangeSchema = new mongoose.Schema(
  {
    status: { type: String, enum: STATUSES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const applicationSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: String, required: true, trim: true, maxlength: 100 },
    role: { type: String, required: true, trim: true, maxlength: 100 },
    status: { type: String, enum: STATUSES, default: 'applied' },
    location: { type: String, trim: true, maxlength: 100, default: '' },
    workMode: { type: String, enum: WORK_MODES, default: 'onsite' },
    jobUrl: { type: String, trim: true, maxlength: 500, default: '' },
    // Calendar dates (no time of day), stored as UTC midnight.
    appliedOn: { type: Date, default: null },
    followUpOn: { type: Date, default: null },
    notes: { type: String, maxlength: 2000, default: '' },
    statusHistory: { type: [statusChangeSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform(_doc, ret) {
        delete ret._id;
        return ret;
      },
    },
  },
);

// Every query is scoped to one owner, so lead the compound indexes with it.
applicationSchema.index({ owner: 1, createdAt: -1 });
applicationSchema.index({ owner: 1, status: 1 });
applicationSchema.index({ owner: 1, followUpOn: 1 });

// Record the status whenever an application is created or its status changes,
// so the UI can show a timeline of how the application progressed.
applicationSchema.pre('save', function recordStatusChange() {
  if (this.isNew || this.isModified('status')) {
    this.statusHistory.push({ status: this.status, changedAt: new Date() });
  }
});

export const Application = mongoose.model('Application', applicationSchema);
