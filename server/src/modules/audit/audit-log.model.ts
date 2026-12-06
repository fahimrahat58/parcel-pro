import { Schema, model, models } from "mongoose";
import { AUDIT_ENTITY_TYPES } from "./audit-log.constant";
import type { AuditLogModel, IAuditLog } from "./audit-log.interface";

const auditLogSchema = new Schema<IAuditLog, AuditLogModel>(
  {
    action: { type: String, required: true, trim: true, maxlength: 120 },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User" },
    actorRole: { type: String, trim: true, maxlength: 32 },
    entityType: { type: String, enum: AUDIT_ENTITY_TYPES, required: true },
    entityId: { type: String, required: true, trim: true, maxlength: 128 },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch" },
    summary: { type: String, required: true, trim: true, maxlength: 500 },
    metadata: {
      type: Schema.Types.Mixed,
      // Service layer must sanitize metadata to exclude secrets/tokens/passwords.
    },
    ip: { type: String, trim: true, maxlength: 128 },
    userAgent: { type: String, trim: true, maxlength: 512 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

// Append-only enforcement (best-effort at model layer; avoid update APIs in services).
auditLogSchema.pre(["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"], function () {
  throw new Error("AuditLog is append-only; updates are not allowed");
});
auditLogSchema.pre("deleteOne", { document: true, query: true }, function () {
  throw new Error("AuditLog is append-only; deletes are not allowed");
});
auditLogSchema.pre(["deleteMany", "findOneAndDelete"], function () {
  throw new Error("AuditLog is append-only; deletes are not allowed");
});

auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 }, { name: "idx_audit_logs_entity_created_desc" });
auditLogSchema.index({ actorUserId: 1, createdAt: -1 }, { name: "idx_audit_logs_actor_created_desc" });
auditLogSchema.index({ action: 1, createdAt: -1 }, { name: "idx_audit_logs_action_created_desc" });

export const AuditLog =
  (models.AuditLog as AuditLogModel) || model<IAuditLog, AuditLogModel>("AuditLog", auditLogSchema);
