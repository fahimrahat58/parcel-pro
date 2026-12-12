import { Types } from "mongoose";
import { PARCEL_STATUS_LABELS, type ParcelStatus } from "./parcel.constant";
import type {
  CodRecordRecord,
  ParcelBranchRef,
  ParcelBranchSummary,
  ParcelEventRecord,
  ParcelRecord,
} from "./parcel.interface";

const isPopulatedBranch = (value: ParcelBranchRef): value is ParcelBranchSummary =>
  !(value instanceof Types.ObjectId) && typeof value === "object" && value !== null && "name" in value;

export const toBranchSummaryDto = (value: ParcelBranchRef) => {
  if (!isPopulatedBranch(value)) {
    return undefined;
  }
  return {
    id: String(value._id),
    name: value.name,
    code: value.code,
    ...(value.district !== undefined ? { district: value.district } : {}),
    ...(value.area !== undefined ? { area: value.area } : {}),
  };
};

const branchIdString = (value: ParcelBranchRef): string =>
  isPopulatedBranch(value) ? String(value._id) : String(value);

export const toParcelDto = (parcel: ParcelRecord) => {
  const originBranch = toBranchSummaryDto(parcel.originBranchId);
  const destinationBranch = toBranchSummaryDto(parcel.destinationBranchId);
  const currentBranch = toBranchSummaryDto(parcel.currentBranchId);

  return {
    id: String(parcel._id),
    trackingId: parcel.trackingId,
    customerId: String(parcel.customerId),
    createdByUserId: String(parcel.createdByUserId),
    originBranchId: branchIdString(parcel.originBranchId),
    destinationBranchId: branchIdString(parcel.destinationBranchId),
    currentBranchId: branchIdString(parcel.currentBranchId),
    ...(originBranch ? { originBranch } : {}),
    ...(destinationBranch ? { destinationBranch } : {}),
    ...(currentBranch ? { currentBranch } : {}),
    sender: {
      name: parcel.sender.name,
      phone: parcel.sender.phone,
      address: parcel.sender.address,
    },
    receiver: {
      name: parcel.receiver.name,
      phone: parcel.receiver.phone,
      address: parcel.receiver.address,
    },
    parcelType: parcel.parcelType,
    weightKg: parcel.weightKg,
    deliveryCharge: parcel.deliveryCharge,
    codAmount: parcel.codAmount,
    totalCollectableAmount: parcel.totalCollectableAmount,
    currency: "BDT" as const,
    paymentType: parcel.paymentType,
    paymentStatus: parcel.paymentStatus,
    codStatus: parcel.codStatus,
    status: parcel.status,
    statusLabel: PARCEL_STATUS_LABELS[parcel.status],
    deliveryAttemptCount: parcel.deliveryAttemptCount,
    ...(parcel.lastDeliveryAttemptAt ? { lastDeliveryAttemptAt: parcel.lastDeliveryAttemptAt } : {}),
    ...(parcel.deliveredAt ? { deliveredAt: parcel.deliveredAt } : {}),
    ...(parcel.cancelledAt ? { cancelledAt: parcel.cancelledAt } : {}),
    ...(parcel.cancelReason ? { cancelReason: parcel.cancelReason } : {}),
    createdAt: parcel.createdAt,
    updatedAt: parcel.updatedAt,
  };
};

export const toCodRecordDto = (codRecord: CodRecordRecord) => ({
  id: String(codRecord._id),
  parcelId: String(codRecord.parcelId),
  branchId: String(codRecord.branchId),
  amountDue: codRecord.amountDue,
  amountCollected: codRecord.amountCollected,
  currency: "BDT" as const,
  status: codRecord.status,
  ...(codRecord.collectedByUserId ? { collectedByUserId: String(codRecord.collectedByUserId) } : {}),
  ...(codRecord.collectedAt ? { collectedAt: codRecord.collectedAt } : {}),
  createdAt: codRecord.createdAt,
  updatedAt: codRecord.updatedAt,
});

export const toParcelEventDto = (event: ParcelEventRecord) => ({
  id: String(event._id),
  type: event.type,
  ...(event.fromStatus ? { fromStatus: event.fromStatus } : {}),
  ...(event.toStatus ? { toStatus: event.toStatus } : {}),
  ...(event.note ? { note: event.note } : {}),
  source: event.source,
  ...(event.actorRole ? { actorRole: event.actorRole } : {}),
  occurredAt: event.occurredAt,
});

export interface PublicTrackingEventDto {
  type: string;
  status?: ParcelStatus;
  statusLabel?: string;
  occurredAt: Date;
}

export interface PublicTrackingDto {
  trackingId: string;
  status: ParcelStatus;
  statusLabel: string;
  bookingDate: Date;
  /** Omitted when no reliable estimate is stored; never fabricated. */
  estimatedDeliveryDate?: Date;
  originBranch?: { name: string; district?: string; area?: string };
  destinationBranch?: { name: string; district?: string; area?: string };
  currentBranch?: { name: string; district?: string; area?: string };
  timeline: PublicTrackingEventDto[];
  updatedAt: Date;
}

const toPublicBranch = (value: ParcelBranchRef) => {
  if (!isPopulatedBranch(value)) return undefined;
  return {
    name: value.name,
    ...(value.district !== undefined ? { district: value.district } : {}),
    ...(value.area !== undefined ? { area: value.area } : {}),
  };
};

/**
 * Separate public DTO. Deliberately excludes contact details, addresses,
 * internal user/branch IDs, staff identity, payment data, and internal notes.
 */
export const toPublicTrackingDto = (
  parcel: ParcelRecord,
  events: ParcelEventRecord[],
): PublicTrackingDto => {
  const timeline: PublicTrackingEventDto[] = events
    .filter((event) => event.type === "created" || event.type === "status_changed" || event.type === "cancelled")
    .map((event) => ({
      type: event.type,
      ...(event.toStatus
        ? { status: event.toStatus, statusLabel: PARCEL_STATUS_LABELS[event.toStatus] }
        : {}),
      occurredAt: event.occurredAt,
    }));

  const originBranch = toPublicBranch(parcel.originBranchId);
  const destinationBranch = toPublicBranch(parcel.destinationBranchId);
  const currentBranch = toPublicBranch(parcel.currentBranchId);

  return {
    trackingId: parcel.trackingId,
    status: parcel.status,
    statusLabel: PARCEL_STATUS_LABELS[parcel.status],
    bookingDate: parcel.createdAt,
    ...(originBranch ? { originBranch } : {}),
    ...(destinationBranch ? { destinationBranch } : {}),
    ...(currentBranch ? { currentBranch } : {}),
    timeline,
    updatedAt: parcel.updatedAt,
  };
};
