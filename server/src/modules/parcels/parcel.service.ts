import { type ClientSession, type FilterQuery, Types } from "mongoose";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { runInTransaction } from "../../utils/mongo-transaction";
import { auditLogService } from "../audit/audit-log.service";
import { branchService, type SafeBranchRecord } from "../branches/branch.service";
import type { UserRole } from "../users/user.constant";
import { PARCEL_AUDIT_ACTIONS } from "./parcel.audit";
import {
  PARCEL_STATUS_LABELS,
  TERMINAL_PARCEL_STATUSES,
  type ParcelStatus,
} from "./parcel.constant";
import type {
  CodRecordRecord,
  IParcel,
  ParcelEventRecord,
  ParcelBranchRef,
  ParcelListFilters,
  ParcelPagination,
  ParcelRecord,
} from "./parcel.interface";
import { Parcel } from "./parcel.model";
import { ParcelEvent } from "./parcel-event.model";
import { CodRecord } from "./cod-record.model";
import {
  calculateDeliveryCharge,
  calculateTotalCollectableAmount,
  roundWeightKg,
} from "./parcel-pricing";
import { generateTrackingId, normalizeTrackingId } from "./parcel-tracking-id";
import {
  canCancelParcel,
  canRoleTransitionParcelStatus,
  getAllowedForwardTransitions,
  isForwardTransitionAllowed,
} from "./parcel.state-machine";
import type {
  CancelParcelInput,
  CollectCodInput,
  CreateParcelInput,
  ListParcelEventsQuery,
  QuoteParcelInput,
  TransitionParcelStatusInput,
} from "./parcel.validation";
import { toPublicTrackingDto, type PublicTrackingDto } from "./parcel.serializer";

const SAFE_BRANCH_PROJECTION = "_id name code district area";
const PARCEL_POPULATE_PATHS = [
  { path: "originBranchId", select: SAFE_BRANCH_PROJECTION },
  { path: "destinationBranchId", select: SAFE_BRANCH_PROJECTION },
  { path: "currentBranchId", select: SAFE_BRANCH_PROJECTION },
];

const TERMINAL_SET = new Set<string>(TERMINAL_PARCEL_STATUSES);

export interface ParcelActorContext {
  userId: string;
  role: UserRole;
  branchId?: string;
  ip?: string;
  userAgent?: string;
}

export interface ParcelDetailResult {
  parcel: ParcelRecord;
  codRecord?: CodRecordRecord;
}

export interface ParcelCreateResult {
  parcel: ParcelRecord;
  created: boolean;
}

export interface ParcelAllowedActions {
  allowedNextStatuses: readonly ParcelStatus[];
  canCancel: boolean;
  canCollectCod: boolean;
  canInitiatePayment: boolean;
}

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;

const duplicateKeyFields = (error: unknown): Record<string, unknown> => {
  if (!error || typeof error !== "object") return {};
  const keyPattern = (error as { keyPattern?: unknown }).keyPattern;
  return keyPattern && typeof keyPattern === "object" ? (keyPattern as Record<string, unknown>) : {};
};

const branchIdOf = (value: ParcelBranchRef): string =>
  value instanceof Types.ObjectId ? String(value) : String(value._id);

const notFound = (): AppError =>
  new AppError("Parcel not found", HTTP_STATUS.NOT_FOUND, { code: "PARCEL_NOT_FOUND" });

const branchUnavailable = (field: string): AppError =>
  new AppError(`${field} branch is not available`, HTTP_STATUS.BAD_REQUEST, {
    code: "BRANCH_NOT_AVAILABLE",
    isOperational: true,
  });

export class ParcelService {
  private async loadParcel(
    filter: FilterQuery<IParcel>,
    session?: ClientSession,
  ): Promise<ParcelRecord | null> {
    const query = Parcel.findOne(filter).populate(PARCEL_POPULATE_PATHS).lean();
    if (session) query.session(session);
    const parcel = await query.exec();
    return (parcel as unknown as ParcelRecord | null) ?? null;
  }

  private async loadParcelById(
    id: string | Types.ObjectId,
    session?: ClientSession,
  ): Promise<ParcelRecord | null> {
    const objectId = typeof id === "string" ? assertValidObjectId(id, "parcelId") : id;
    return this.loadParcel({ _id: objectId }, session);
  }

  private async getActiveBranch(id: string, field: string): Promise<SafeBranchRecord> {
    const branch = await branchService.findById(id);
    if (!branch || !branch.isActive) {
      throw branchUnavailable(field);
    }
    return branch;
  }

  private assertCanView(parcel: ParcelRecord, actor: ParcelActorContext): void {
    if (actor.role === "admin") return;
    if (actor.role === "operator") {
      if (!actor.branchId || branchIdOf(parcel.currentBranchId) !== actor.branchId) {
        throw notFound();
      }
      return;
    }
    if (String(parcel.customerId) !== actor.userId) {
      throw notFound();
    }
  }

  private assertOperatorOrAdminBranchScope(
    parcel: Pick<IParcel, "currentBranchId">,
    actor: ParcelActorContext,
  ): void {
    if (actor.role === "admin") return;
    if (actor.role !== "operator" || !actor.branchId) {
      throw new AppError("Operator account required", HTTP_STATUS.FORBIDDEN, {
        code: "OPERATOR_ACCOUNT_REQUIRED",
      });
    }
    if (String(parcel.currentBranchId) !== actor.branchId) {
      throw notFound();
    }
  }

  async listBookingBranches() {
    const result = await branchService.list(
      { isActive: true },
      { page: 1, limit: 100, sortBy: "name", sortOrder: "asc" },
    );
    return result.items.map((branch) => ({
      id: String(branch._id),
      name: branch.name,
      code: branch.code,
      ...(branch.district !== undefined ? { district: branch.district } : {}),
      ...(branch.area !== undefined ? { area: branch.area } : {}),
    }));
  }

  async quote(input: QuoteParcelInput) {
    const [origin, destination] = await Promise.all([
      this.getActiveBranch(input.originBranchId, "Origin"),
      this.getActiveBranch(input.destinationBranchId, "Destination"),
    ]);

    const pricing = calculateDeliveryCharge({
      ...(origin.district !== undefined ? { originDistrict: origin.district } : {}),
      ...(destination.district !== undefined ? { destinationDistrict: destination.district } : {}),
      weightKg: roundWeightKg(input.weightKg),
    });

    return {
      ...pricing,
      originBranch: { id: String(origin._id), name: origin.name, code: origin.code },
      destinationBranch: {
        id: String(destination._id),
        name: destination.name,
        code: destination.code,
      },
    };
  }

  private async generateUniqueTrackingId(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateTrackingId();
      const exists = await Parcel.exists({ trackingId: candidate });
      if (!exists) return candidate;
    }
    // Extremely unlikely fallback; the unique index remains the source of truth.
    return generateTrackingId();
  }

  async create(input: CreateParcelInput, actor: ParcelActorContext): Promise<ParcelCreateResult> {
    if (actor.role !== "customer") {
      throw new AppError("Only customers can create self-service parcel bookings", HTTP_STATUS.FORBIDDEN, {
        code: "CUSTOMER_ACCOUNT_REQUIRED",
      });
    }

    if (input.idempotencyKey) {
      const existing = await this.loadParcel({
        customerId: assertValidObjectId(actor.userId, "customerId"),
        idempotencyKey: input.idempotencyKey,
      });
      if (existing) {
        return { parcel: existing, created: false };
      }
    }

    const [origin, destination] = await Promise.all([
      this.getActiveBranch(input.originBranchId, "Origin"),
      this.getActiveBranch(input.destinationBranchId, "Destination"),
    ]);

    const weightKg = roundWeightKg(input.weightKg);
    const pricing = calculateDeliveryCharge({
      ...(origin.district !== undefined ? { originDistrict: origin.district } : {}),
      ...(destination.district !== undefined ? { destinationDistrict: destination.district } : {}),
      weightKg,
    });
    const codAmount = input.paymentType === "cod" ? input.codAmount : 0;
    const totalCollectableAmount = calculateTotalCollectableAmount(
      pricing.deliveryCharge,
      codAmount,
    );

    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const trackingId = await this.generateUniqueTrackingId();
      try {
        const parcelId = await runInTransaction(async (session) => {
          const now = new Date();
          const customerId = assertValidObjectId(actor.userId, "customerId");
          const created = await Parcel.create(
            [
              {
                trackingId,
                customerId,
                createdByUserId: customerId,
                originBranchId: origin._id,
                destinationBranchId: destination._id,
                currentBranchId: origin._id,
                sender: input.sender,
                receiver: input.receiver,
                parcelType: input.parcelType,
                weightKg,
                deliveryCharge: pricing.deliveryCharge,
                codAmount,
                totalCollectableAmount,
                paymentType: input.paymentType,
                paymentStatus: input.paymentType === "cod" ? "unpaid" : "pending",
                codStatus: input.paymentType === "cod" ? "pending" : "not_applicable",
                status: "booked",
                deliveryAttemptCount: 0,
                ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
              },
            ],
            { session },
          );

          const parcel = created[0];
          if (!parcel) throw new Error("Failed to create parcel");

          if (input.paymentType === "cod") {
            await CodRecord.create(
              [
                {
                  parcelId: parcel._id,
                  branchId: origin._id,
                  amountDue: totalCollectableAmount,
                  amountCollected: 0,
                  status: "pending",
                },
              ],
              { session },
            );
          }

          await ParcelEvent.create(
            [
              {
                parcelId: parcel._id,
                trackingId,
                type: "created",
                toStatus: "booked",
                note: "Parcel booked",
                metadata: {
                  paymentType: input.paymentType,
                  deliveryCharge: pricing.deliveryCharge,
                  codAmount,
                  totalCollectableAmount,
                },
                actorUserId: customerId,
                actorRole: actor.role,
                branchId: origin._id,
                source: "customer",
                occurredAt: now,
              },
            ],
            { session },
          );

          await auditLogService.create({
            action: PARCEL_AUDIT_ACTIONS.created,
            actorUserId: customerId,
            actorRole: actor.role,
            entityType: "parcel",
            entityId: parcel._id,
            branchId: origin._id,
            summary: "Parcel booked",
            metadata: {
              trackingId,
              originBranchId: String(origin._id),
              destinationBranchId: String(destination._id),
              status: "booked",
              paymentType: input.paymentType,
              deliveryCharge: pricing.deliveryCharge,
              codAmount,
              totalCollectableAmount,
            },
            ...(actor.ip ? { ip: actor.ip } : {}),
            ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
            session,
          });

          return String(parcel._id);
        });

        const loaded = await this.loadParcelById(parcelId);
        if (!loaded) throw new Error("Failed to load created parcel");
        return { parcel: loaded, created: true };
      } catch (error) {
        lastError = error;
        const fields = duplicateKeyFields(error);
        if (isDuplicateKeyError(error) && fields.idempotencyKey && input.idempotencyKey) {
          const existing = await this.loadParcel({
            customerId: assertValidObjectId(actor.userId, "customerId"),
            idempotencyKey: input.idempotencyKey,
          });
          if (existing) return { parcel: existing, created: false };
        }
        if (isDuplicateKeyError(error) && fields.trackingId) {
          continue;
        }
        throw error;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Unable to allocate a unique tracking ID");
  }

  async list(
    filters: ParcelListFilters,
    pagination: ParcelPagination,
    actor: ParcelActorContext,
  ) {
    const query: FilterQuery<IParcel> = {};

    if (actor.role === "customer") {
      query.customerId = assertValidObjectId(actor.userId, "customerId");
    } else if (actor.role === "operator") {
      if (!actor.branchId) {
        throw new AppError("Operator branch assignment is required", HTTP_STATUS.FORBIDDEN, {
          code: "OPERATOR_BRANCH_REQUIRED",
        });
      }
      if (filters.branchId && filters.branchId !== actor.branchId) {
        throw new AppError("Branch scope is not allowed", HTTP_STATUS.FORBIDDEN, {
          code: "BRANCH_SCOPE_FORBIDDEN",
        });
      }
      const branchObjId = assertValidObjectId(actor.branchId, "branchId");
      // Operational views are server-enforced to the operator's assigned branch.
      switch (filters.view) {
        case "at_branch":
          query.currentBranchId = branchObjId;
          if (!filters.status) query.status = { $nin: ["delivered", "cancelled"] } as unknown as ParcelStatus;
          break;
        case "incoming":
          query.destinationBranchId = branchObjId;
          query.currentBranchId = { $ne: branchObjId } as unknown as Types.ObjectId;
          if (!filters.status) query.status = { $in: ["booked", "received_at_origin", "in_transit"] } as unknown as ParcelStatus;
          break;
        case "booked_here":
          query.originBranchId = branchObjId;
          break;
        case "destined_here":
          query.destinationBranchId = branchObjId;
          break;
        default:
          // Default operator scope: parcels currently at the operator's branch.
          if (!filters.branchId) query.currentBranchId = branchObjId;
          break;
      }
      // When no view is selected, preserve strict current-branch scoping.
      if (!filters.view) {
        query.currentBranchId = branchObjId;
      }
    } else if (filters.branchId) {
      const branchObjId = assertValidObjectId(filters.branchId, "branchId");
      // Admin may use the same operational views when a branch is selected.
      switch (filters.view) {
        case "at_branch":
          query.currentBranchId = branchObjId;
          if (!filters.status) query.status = { $nin: ["delivered", "cancelled"] } as unknown as ParcelStatus;
          break;
        case "incoming":
          query.destinationBranchId = branchObjId;
          query.currentBranchId = { $ne: branchObjId } as unknown as Types.ObjectId;
          if (!filters.status) query.status = { $in: ["booked", "received_at_origin", "in_transit"] } as unknown as ParcelStatus;
          break;
        case "booked_here":
          query.originBranchId = branchObjId;
          break;
        case "destined_here":
          query.destinationBranchId = branchObjId;
          break;
        default:
          query.$or = [
            { originBranchId: branchObjId },
            { currentBranchId: branchObjId },
          ];
          break;
      }
    } else if (filters.view) {
      // Admin global view without branch is ambiguous; require branchId.
      throw new AppError("branchId is required when using a branch view filter", HTTP_STATUS.BAD_REQUEST, {
        code: "BRANCH_ID_REQUIRED",
      });
    }

    if (filters.status) query.status = filters.status;
    if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
    if (filters.codStatus) query.codStatus = filters.codStatus;

    if (filters.fromDate || filters.toDate) {
      const range: Record<string, Date> = {};
      if (filters.fromDate) range.$gte = filters.fromDate;
      if (filters.toDate) range.$lte = filters.toDate;
      query.createdAt = range;
    }

    if (filters.search) {
      const pattern = new RegExp(escapeRegex(filters.search.trim()), "i");
      const searchClauses: FilterQuery<IParcel>[] = [
        { trackingId: pattern },
        { "receiver.name": pattern },
      ];
      if (actor.role === "operator" || actor.role === "admin") {
        searchClauses.push({ "receiver.phone": pattern });
      }
      query.$and = [...(Array.isArray(query.$and) ? query.$and : []), { $or: searchClauses }];
    }

    const sort: Record<string, 1 | -1> = {
      [pagination.sortBy]: pagination.sortOrder === "asc" ? 1 : -1,
      _id: pagination.sortOrder === "asc" ? 1 : -1,
    };
    const skip = (pagination.page - 1) * pagination.limit;

    const [items, total] = await Promise.all([
      Parcel.find(query)
        .populate(PARCEL_POPULATE_PATHS)
        .sort(sort)
        .skip(skip)
        .limit(pagination.limit)
        .lean()
        .exec(),
      Parcel.countDocuments(query).exec(),
    ]);

    return {
      items: items as unknown as ParcelRecord[],
      meta: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(total / pagination.limit) || 1,
        sortBy: pagination.sortBy,
        sortOrder: pagination.sortOrder,
      },
    };
  }

  async getById(id: string, actor: ParcelActorContext): Promise<ParcelDetailResult> {
    const parcel = await this.loadParcelById(id);
    if (!parcel) throw notFound();
    this.assertCanView(parcel, actor);

    const codRecord = await CodRecord.findOne({ parcelId: parcel._id }).lean().exec();
    return {
      parcel,
      ...(codRecord ? { codRecord: codRecord as unknown as CodRecordRecord } : {}),
    };
  }

  async getEvents(id: string, actor: ParcelActorContext, query: ListParcelEventsQuery) {
    const parcel = await this.loadParcelById(id);
    if (!parcel) throw notFound();
    this.assertCanView(parcel, actor);

    const events = await ParcelEvent.find({ parcelId: parcel._id })
      .sort({ occurredAt: 1, _id: 1 })
      .limit(query.limit)
      .lean()
      .exec();

    return events as unknown as ParcelEventRecord[];
  }

  async transitionStatus(
    id: string,
    input: TransitionParcelStatusInput,
    actor: ParcelActorContext,
  ): Promise<ParcelDetailResult> {
    if (!canRoleTransitionParcelStatus(actor.role)) {
      throw new AppError("Insufficient permissions", HTTP_STATUS.FORBIDDEN, {
        code: "FORBIDDEN",
      });
    }

    const parcelId = assertValidObjectId(id, "parcelId");

    await runInTransaction(async (session) => {
      const parcel = await Parcel.findById(parcelId).session(session).exec();
      if (!parcel) throw notFound();
      this.assertOperatorOrAdminBranchScope(parcel, actor);

      const fromStatus = parcel.status;
      if (!isForwardTransitionAllowed(fromStatus, input.toStatus)) {
        throw new AppError(
          `Cannot transition parcel from ${PARCEL_STATUS_LABELS[fromStatus]} to ${PARCEL_STATUS_LABELS[input.toStatus]}`,
          HTTP_STATUS.CONFLICT,
          { code: "INVALID_STATUS_TRANSITION" },
        );
      }

      // Same-origin/destination exception: allow origin receipt -> out_for_delivery only when both branches match.
      if (fromStatus === "received_at_origin" && input.toStatus === "out_for_delivery") {
        if (String(parcel.originBranchId) !== String(parcel.destinationBranchId)) {
          throw new AppError(
            "Direct dispatch from origin is only allowed when origin and destination branches are the same",
            HTTP_STATUS.CONFLICT,
            { code: "INVALID_STATUS_TRANSITION" },
          );
        }
      }

      if (input.toStatus === "delivered" && parcel.paymentType === "cod") {
        const codRecord = await CodRecord.findOne({ parcelId: parcel._id }).session(session).exec();
        if (!codRecord || codRecord.status !== "collected" || codRecord.amountCollected < codRecord.amountDue) {
          throw new AppError(
            "COD collection must be recorded before the parcel can be delivered",
            HTTP_STATUS.CONFLICT,
            { code: "COD_NOT_COLLECTED" },
          );
        }
      }

      const now = new Date();
      const update: Record<string, unknown> = { $set: { status: input.toStatus } };
      if (input.toStatus === "delivered") {
        (update.$set as Record<string, unknown>).deliveredAt = now;
      }
      if (input.toStatus === "delivery_failed") {
        (update.$set as Record<string, unknown>).lastDeliveryAttemptAt = now;
      }
      if (input.toStatus === "out_for_delivery") {
        update.$inc = { deliveryAttemptCount: 1 };
      }

      const updated = await Parcel.findOneAndUpdate(
        { _id: parcel._id, status: fromStatus },
        update,
        { new: true, session },
      ).exec();

      if (!updated) {
        throw new AppError("Parcel status changed concurrently; refresh and try again", HTTP_STATUS.CONFLICT, {
          code: "PARCEL_STATUS_CONFLICT",
        });
      }

      await ParcelEvent.create(
        [
          {
            parcelId: parcel._id,
            trackingId: parcel.trackingId,
            type: "status_changed",
            fromStatus,
            toStatus: input.toStatus,
            ...(input.note ? { note: input.note } : {}),
            metadata: {
              actorRole: actor.role,
              ...(input.toStatus === "out_for_delivery"
                ? { attempt: updated.deliveryAttemptCount }
                : {}),
            },
            actorUserId: assertValidObjectId(actor.userId, "actorUserId"),
            actorRole: actor.role,
            ...(actor.branchId ? { branchId: assertValidObjectId(actor.branchId, "branchId") } : {}),
            source: actor.role,
            occurredAt: now,
          },
        ],
        { session },
      );

      await auditLogService.create({
        action: PARCEL_AUDIT_ACTIONS.statusChanged,
        actorUserId: actor.userId,
        actorRole: actor.role,
        entityType: "parcel",
        entityId: parcel._id,
        ...(actor.branchId ? { branchId: actor.branchId } : {}),
        summary: "Parcel status changed",
        metadata: {
          trackingId: parcel.trackingId,
          fromStatus,
          toStatus: input.toStatus,
          deliveryAttemptCount: updated.deliveryAttemptCount,
        },
        ...(actor.ip ? { ip: actor.ip } : {}),
        ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
        session,
      });
    });

    return this.getById(id, actor);
  }

  async cancel(
    id: string,
    input: CancelParcelInput,
    actor: ParcelActorContext,
  ): Promise<ParcelDetailResult> {
    const parcelId = assertValidObjectId(id, "parcelId");

    await runInTransaction(async (session) => {
      const parcel = await Parcel.findById(parcelId).session(session).exec();
      if (!parcel) throw notFound();

      const isOwner = String(parcel.customerId) === actor.userId;
      if (actor.role === "operator") {
        this.assertOperatorOrAdminBranchScope(parcel, actor);
      } else if (actor.role === "customer" && !isOwner) {
        throw notFound();
      }

      if (TERMINAL_SET.has(parcel.status)) {
        throw new AppError("Parcel is already in a terminal state", HTTP_STATUS.CONFLICT, {
          code: "PARCEL_TERMINAL",
        });
      }

      if (!canCancelParcel(actor.role, parcel.status, isOwner)) {
        throw new AppError("Parcel cannot be cancelled in its current state", HTTP_STATUS.CONFLICT, {
          code: "CANCELLATION_NOT_ALLOWED",
        });
      }

      const fromStatus = parcel.status;
      const now = new Date();
      const updated = await Parcel.findOneAndUpdate(
        { _id: parcel._id, status: fromStatus },
        {
          $set: {
            status: "cancelled",
            cancelledAt: now,
            cancelReason: input.reason,
            ...(parcel.paymentType === "cod" ? { codStatus: "cancelled" } : {}),
          },
        },
        { new: true, session },
      ).exec();

      if (!updated) {
        throw new AppError("Parcel status changed concurrently; refresh and try again", HTTP_STATUS.CONFLICT, {
          code: "PARCEL_STATUS_CONFLICT",
        });
      }

      if (parcel.paymentType === "cod") {
        await CodRecord.findOneAndUpdate(
          { parcelId: parcel._id, status: "pending" },
          { $set: { status: "cancelled" } },
          { session },
        ).exec();
      }

      await ParcelEvent.create(
        [
          {
            parcelId: parcel._id,
            trackingId: parcel.trackingId,
            type: "cancelled",
            fromStatus,
            toStatus: "cancelled",
            note: input.reason,
            metadata: { actorRole: actor.role, source: actor.role },
            actorUserId: assertValidObjectId(actor.userId, "actorUserId"),
            actorRole: actor.role,
            ...(actor.branchId ? { branchId: assertValidObjectId(actor.branchId, "branchId") } : {}),
            source: actor.role,
            occurredAt: now,
          },
        ],
        { session },
      );

      await auditLogService.create({
        action: PARCEL_AUDIT_ACTIONS.cancelled,
        actorUserId: actor.userId,
        actorRole: actor.role,
        entityType: "parcel",
        entityId: parcel._id,
        ...(actor.branchId ? { branchId: actor.branchId } : {}),
        summary: "Parcel cancelled",
        metadata: {
          trackingId: parcel.trackingId,
          fromStatus,
          toStatus: "cancelled",
        },
        ...(actor.ip ? { ip: actor.ip } : {}),
        ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
        session,
      });
    });

    return this.getById(id, actor);
  }

  async collectCod(
    id: string,
    input: CollectCodInput,
    actor: ParcelActorContext,
  ): Promise<ParcelDetailResult> {
    if (actor.role !== "operator" && actor.role !== "admin") {
      throw new AppError("Insufficient permissions", HTTP_STATUS.FORBIDDEN, {
        code: "FORBIDDEN",
      });
    }

    const parcelId = assertValidObjectId(id, "parcelId");

    await runInTransaction(async (session) => {
      const parcel = await Parcel.findById(parcelId).session(session).exec();
      if (!parcel) throw notFound();
      this.assertOperatorOrAdminBranchScope(parcel, actor);

      if (parcel.paymentType !== "cod") {
        throw new AppError("Parcel is not a cash-on-delivery parcel", HTTP_STATUS.CONFLICT, {
          code: "PARCEL_NOT_COD",
        });
      }

      if (parcel.status !== "out_for_delivery") {
        throw new AppError(
          "COD can only be collected while the parcel is out for delivery",
          HTTP_STATUS.CONFLICT,
          { code: "COD_COLLECTION_NOT_ALLOWED" },
        );
      }

      const codRecord = await CodRecord.findOne({ parcelId: parcel._id }).session(session).exec();
      if (!codRecord) {
        throw new AppError("COD record not found", HTTP_STATUS.NOT_FOUND, {
          code: "COD_RECORD_NOT_FOUND",
        });
      }

      if (codRecord.status === "collected") {
        throw new AppError("COD has already been recorded for this parcel", HTTP_STATUS.CONFLICT, {
          code: "COD_ALREADY_COLLECTED",
        });
      }
      if (codRecord.status !== "pending") {
        throw new AppError("COD is not collectable for this parcel", HTTP_STATUS.CONFLICT, {
          code: "COD_COLLECTION_NOT_ALLOWED",
        });
      }
      if (input.amountCollected < codRecord.amountDue) {
        throw new AppError(
          `Collected amount must be at least the amount due (${codRecord.amountDue} BDT)`,
          HTTP_STATUS.BAD_REQUEST,
          {
            code: "COD_AMOUNT_BELOW_DUE",
            details: [{ path: "amountCollected", message: "Amount is below the amount due" }],
          },
        );
      }

      const now = new Date();
      const updatedCod = await CodRecord.findOneAndUpdate(
        { _id: codRecord._id, status: "pending" },
        {
          $set: {
            status: "collected",
            amountCollected: input.amountCollected,
            collectedByUserId: assertValidObjectId(actor.userId, "actorUserId"),
            collectedAt: now,
          },
        },
        { new: true, session },
      ).exec();

      if (!updatedCod) {
        throw new AppError("COD collection was already recorded", HTTP_STATUS.CONFLICT, {
          code: "COD_ALREADY_COLLECTED",
        });
      }

      await Parcel.updateOne(
        { _id: parcel._id },
        { $set: { codStatus: "collected" } },
        { session },
      ).exec();

      await ParcelEvent.create(
        [
          {
            parcelId: parcel._id,
            trackingId: parcel.trackingId,
            type: "cod_collected",
            note: "COD collected",
            metadata: {
              amountDue: updatedCod.amountDue,
              amountCollected: updatedCod.amountCollected,
            },
            actorUserId: assertValidObjectId(actor.userId, "actorUserId"),
            actorRole: actor.role,
            ...(actor.branchId ? { branchId: assertValidObjectId(actor.branchId, "branchId") } : {}),
            source: actor.role,
            occurredAt: now,
          },
        ],
        { session },
      );

      await auditLogService.create({
        action: PARCEL_AUDIT_ACTIONS.codCollected,
        actorUserId: actor.userId,
        actorRole: actor.role,
        entityType: "parcel",
        entityId: parcel._id,
        ...(actor.branchId ? { branchId: actor.branchId } : {}),
        summary: "COD collection recorded",
        metadata: {
          trackingId: parcel.trackingId,
          amountDue: updatedCod.amountDue,
          amountCollected: updatedCod.amountCollected,
          codStatus: updatedCod.status,
        },
        ...(actor.ip ? { ip: actor.ip } : {}),
        ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
        session,
      });
    });

    return this.getById(id, actor);
  }

  async getPublicTracking(trackingId: string): Promise<PublicTrackingDto> {
    const normalized = normalizeTrackingId(trackingId);
    const parcel = await this.loadParcel({ trackingId: normalized });
    if (!parcel) {
      throw new AppError("Tracking ID not found", HTTP_STATUS.NOT_FOUND, {
        code: "TRACKING_NOT_FOUND",
      });
    }

    const events = await ParcelEvent.find({ parcelId: parcel._id })
      .sort({ occurredAt: 1, _id: 1 })
      .lean()
      .exec();

    return toPublicTrackingDto(parcel, events as unknown as ParcelEventRecord[]);
  }

  getAllowedActions(parcel: ParcelRecord, actor: ParcelActorContext): ParcelAllowedActions {
    const allowedNextStatuses =
      canRoleTransitionParcelStatus(actor.role) && !TERMINAL_SET.has(parcel.status)
        ? getAllowedForwardTransitions(parcel.status)
        : [];

    const isOwner = String(parcel.customerId) === actor.userId;
    const canCancel = canCancelParcel(actor.role, parcel.status, isOwner);
    const canCollectCod =
      (actor.role === "operator" || actor.role === "admin") &&
      parcel.paymentType === "cod" &&
      parcel.status === "out_for_delivery" &&
      parcel.codStatus === "pending";
    const canInitiatePayment =
      actor.role === "customer" &&
      isOwner &&
      parcel.paymentType === "prepaid" &&
      parcel.status !== "cancelled" &&
      parcel.paymentStatus !== "paid";

    return { allowedNextStatuses, canCancel, canCollectCod, canInitiatePayment };
  }
}

export const parcelService = new ParcelService();
