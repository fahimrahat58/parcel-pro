import { Types, type ClientSession } from "mongoose";
import { assertValidObjectId } from "../../utils/object-id";
import { sanitizeText } from "../../utils/security";
import { AuditLog } from "./audit-log.model";
import type { IAuditLog } from "./audit-log.interface";
import type { AuditEntityType } from "./audit-log.constant";

const SENSITIVE_KEY_PATTERN =
  /password|passwd|pwd|pass(word)?hash|token|refresh|access|secret|cookie|authorization|authentication|authenticate|set-cookie|csrf|api[-_]?key|jwt|otp|credential|private[-_]?key|session[-_]?id|bearer/i;

const MAX_METADATA_DEPTH = 3;
const MAX_METADATA_KEYS = 20;
const MAX_STRING_LENGTH = 500;
const MAX_ARRAY_LENGTH = 20;
const MAX_TOTAL_SERIALIZED_CHARS = 4000;

export interface CreateAuditLogInput {
  action: string;
  actorUserId?: string | Types.ObjectId;
  actorRole?: string;
  entityType: AuditEntityType;
  entityId: string | Types.ObjectId;
  branchId?: string | Types.ObjectId;
  summary: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  session?: ClientSession;
}

export interface AuditLogQueryInput {
  actorUserId?: string;
  entityType?: AuditEntityType;
  entityId?: string;
  action?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
  sortOrder?: "asc" | "desc";
}

const toOptionalObjectId = (value: string | Types.ObjectId | undefined, fieldName: string) => {
  if (value === undefined) return undefined;
  return typeof value === "string" ? assertValidObjectId(value, fieldName) : value;
};

type SizeBudget = { remaining: number };

const consumeBudget = (budget: SizeBudget, text: string): boolean => {
  if (budget.remaining <= 0) return false;
  budget.remaining -= text.length;
  return budget.remaining >= 0;
};

const sanitizeMetadataValue = (
  value: unknown,
  depth: number,
  seen: WeakSet<object>,
  budget: SizeBudget,
): unknown => {
  if (budget.remaining <= 0) return "[REDACTED_SIZE_LIMIT]";
  if (value === null) return null;
  if (depth > MAX_METADATA_DEPTH) return "[REDACTED_DEPTH]";

  if (typeof value === "string") {
    const truncated = value.slice(0, MAX_STRING_LENGTH);
    consumeBudget(budget, truncated);
    return truncated;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return undefined;
    consumeBudget(budget, String(value));
    return value;
  }
  if (typeof value === "boolean") {
    consumeBudget(budget, value ? "true" : "false");
    return value;
  }
  if (value instanceof Date) {
    const iso = value.toISOString();
    consumeBudget(budget, iso);
    return iso;
  }
  if (typeof value === "bigint") {
    const s = value.toString();
    consumeBudget(budget, s);
    return s;
  }
  if (typeof value === "symbol" || typeof value === "function") {
    return undefined;
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) return "[REDACTED_CIRCULAR]";
    seen.add(value);
    const out = value.slice(0, MAX_ARRAY_LENGTH).map((item) => sanitizeMetadataValue(item, depth + 1, seen, budget));
    seen.delete(value);
    return out;
  }

  if (typeof value === "object") {
    if (seen.has(value)) return "[REDACTED_CIRCULAR]";
    seen.add(value);
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(0, MAX_METADATA_KEYS);
    for (const [key, nested] of entries) {
      if (budget.remaining <= 0) {
        out._truncated = true;
        break;
      }
      consumeBudget(budget, key);
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = "[REDACTED]";
        continue;
      }
      const sanitized = sanitizeMetadataValue(nested, depth + 1, seen, budget);
      if (sanitized !== undefined) {
        out[key] = sanitized;
      }
    }
    seen.delete(value);
    return out;
  }

  return undefined;
};

export const sanitizeAuditMetadata = (
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined => {
  // Key-based sanitization is defensive only; it cannot guarantee detection of arbitrary secrets embedded
  // inside ordinary string values. Callers must never pass raw tokens/passwords/secrets/request bodies.
  if (!metadata) return undefined;
  const budget: SizeBudget = { remaining: MAX_TOTAL_SERIALIZED_CHARS };
  const sanitized = sanitizeMetadataValue(metadata, 0, new WeakSet<object>(), budget);
  if (!sanitized || typeof sanitized !== "object" || Array.isArray(sanitized)) return undefined;
  return sanitized as Record<string, unknown>;
};

export class AuditLogService {
  async create(input: CreateAuditLogInput): Promise<IAuditLog & { _id: Types.ObjectId }> {
    // Explicit sanitization/allowlist-style redaction before persistence.
    const metadata = sanitizeAuditMetadata(input.metadata);

    const payload = {
      action: input.action.trim(),
      ...(input.actorUserId ? { actorUserId: toOptionalObjectId(input.actorUserId, "actorUserId") } : {}),
      ...(input.actorRole ? { actorRole: input.actorRole } : {}),
      entityType: input.entityType,
      entityId: String(input.entityId),
      ...(input.branchId ? { branchId: toOptionalObjectId(input.branchId, "branchId") } : {}),
      summary: input.summary.trim().slice(0, 500),
      ...(metadata ? { metadata } : {}),
      ...(sanitizeText(input.ip, 128) ? { ip: sanitizeText(input.ip, 128) } : {}),
      ...(sanitizeText(input.userAgent, 512) ? { userAgent: sanitizeText(input.userAgent, 512) } : {}),
    };

    const doc = input.session
      ? (await AuditLog.create([payload], { session: input.session }))[0]
      : await AuditLog.create(payload);

    if (!doc) {
      throw new Error("Failed to create audit log");
    }

    return doc.toObject() as IAuditLog & { _id: Types.ObjectId };
  }

  async query(input: AuditLogQueryInput) {
    const page = Math.max(1, input.page ?? 1);
    const limit = Math.min(100, Math.max(1, input.limit ?? 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (input.actorUserId) filter.actorUserId = assertValidObjectId(input.actorUserId, "actorUserId");
    if (input.entityType) filter.entityType = input.entityType;
    if (input.entityId) filter.entityId = input.entityId;
    if (input.action) filter.action = input.action;
    if (input.from || input.to) {
      const createdAt: Record<string, Date> = {};
      if (input.from) {
        const d = input.from.length === 10 ? new Date(input.from + "T00:00:00.000Z") : new Date(input.from);
        if (!Number.isNaN(d.getTime())) createdAt.$gte = d;
      }
      if (input.to) {
        const d = input.to.length === 10 ? new Date(input.to + "T23:59:59.999Z") : new Date(input.to);
        if (!Number.isNaN(d.getTime())) createdAt.$lte = d;
      }
      if (Object.keys(createdAt).length) filter.createdAt = createdAt;
    }

    const sortDir = input.sortOrder === "asc" ? 1 : -1;
    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: sortDir, _id: sortDir }).skip(skip).limit(limit).lean().exec(),
      AuditLog.countDocuments(filter).exec(),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        sortOrder: input.sortOrder ?? "desc",
      },
    };
  }

  async findById(id: string | Types.ObjectId) {
    const objectId = toOptionalObjectId(id, "id");
    if (!objectId) return null;
    return AuditLog.findById(objectId).lean().exec();
  }

  async findByEntity(entityType: AuditEntityType, entityId: string | Types.ObjectId) {
    return AuditLog.find({ entityType, entityId: String(entityId) }).sort({ createdAt: -1 }).lean().exec();
  }
}

export const auditLogService = new AuditLogService();
