import type { HydratedDocument, Model, Types } from "mongoose";
import type {
  ParcelCodStatus,
  ParcelEventSource,
  ParcelEventType,
  ParcelListSortField,
  ParcelPaymentStatus,
  ParcelPaymentType,
  ParcelStatus,
  ParcelType,
  CodRecordStatus,
} from "./parcel.constant";

export interface IParcelContact {
  name: string;
  phone: string;
  address: string;
}

export interface IParcel {
  trackingId: string;
  customerId: Types.ObjectId;
  createdByUserId: Types.ObjectId;
  originBranchId: Types.ObjectId;
  destinationBranchId: Types.ObjectId;
  currentBranchId: Types.ObjectId;
  sender: IParcelContact;
  receiver: IParcelContact;
  parcelType: ParcelType;
  weightKg: number;
  deliveryCharge: number;
  codAmount: number;
  totalCollectableAmount: number;
  paymentType: ParcelPaymentType;
  paymentStatus: ParcelPaymentStatus;
  codStatus: ParcelCodStatus;
  status: ParcelStatus;
  deliveryAttemptCount: number;
  lastDeliveryAttemptAt?: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ParcelDocument = HydratedDocument<IParcel>;
export type ParcelModel = Model<IParcel>;

export interface ParcelBranchSummary {
  _id: Types.ObjectId;
  name: string;
  code: string;
  district?: string;
  area?: string;
}

export type ParcelBranchRef = Types.ObjectId | ParcelBranchSummary;

export type ParcelRecord = Omit<
  IParcel,
  "originBranchId" | "destinationBranchId" | "currentBranchId"
> & {
  _id: Types.ObjectId;
  originBranchId: ParcelBranchRef;
  destinationBranchId: ParcelBranchRef;
  currentBranchId: ParcelBranchRef;
};

export type ParcelEventRecord = IParcelEvent & { _id: Types.ObjectId };
export type CodRecordRecord = ICodRecord & { _id: Types.ObjectId };

export interface IParcelEvent {
  parcelId: Types.ObjectId;
  trackingId: string;
  type: ParcelEventType;
  fromStatus?: ParcelStatus;
  toStatus?: ParcelStatus;
  note?: string;
  metadata?: Record<string, unknown>;
  actorUserId?: Types.ObjectId;
  actorRole?: string;
  branchId?: Types.ObjectId;
  source: ParcelEventSource;
  occurredAt: Date;
  createdAt: Date;
}

export type ParcelEventDocument = HydratedDocument<IParcelEvent>;
export type ParcelEventModel = Model<IParcelEvent>;

export interface ICodRecord {
  parcelId: Types.ObjectId;
  branchId: Types.ObjectId;
  amountDue: number;
  amountCollected: number;
  status: CodRecordStatus;
  collectedByUserId?: Types.ObjectId;
  collectedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type CodRecordDocument = HydratedDocument<ICodRecord>;
export type CodRecordModel = Model<ICodRecord>;

export interface ParcelListFilters {
  status?: ParcelStatus;
  paymentStatus?: ParcelPaymentStatus;
  codStatus?: ParcelCodStatus;
  branchId?: string;
  view?: "at_branch" | "incoming" | "booked_here" | "destined_here";
  search?: string;
  fromDate?: Date;
  toDate?: Date;
}

export interface ParcelPagination {
  page: number;
  limit: number;
  sortBy: ParcelListSortField;
  sortOrder: "asc" | "desc";
}
