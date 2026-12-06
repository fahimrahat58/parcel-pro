import { Schema, model, models, type Model } from "mongoose";

/**
 * Small, single-purpose coordination document used to serialize operations that
 * must re-check a global invariant inside a MongoDB transaction.
 *
 * This is intentionally NOT business data: it exists only so concurrent
 * transactions touch a common document and therefore conflict/retry, rather
 * than committing two individually-valid changes that together break the
 * invariant (for example, suspending the last two active admins).
 */
export interface ISystemLock {
  key: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const systemLockSchema = new Schema<ISystemLock>(
  {
    key: { type: String, required: true, trim: true },
    version: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

systemLockSchema.index({ key: 1 }, { unique: true, name: "uniq_system_locks_key" });

export type SystemLockModel = Model<ISystemLock>;

export const SystemLock =
  (models.SystemLock as SystemLockModel) || model<ISystemLock, SystemLockModel>("SystemLock", systemLockSchema);
