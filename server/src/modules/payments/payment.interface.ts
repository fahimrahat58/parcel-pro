import type { HydratedDocument, Model, Types } from "mongoose";
import type {
  PaymentCurrency,
  PaymentProvider,
  PaymentPurpose,
  PaymentStatus,
} from "./payment.constant";

export interface IPayment {
  parcelId: Types.ObjectId;
  customerId: Types.ObjectId;
  provider: PaymentProvider;
  purpose: PaymentPurpose;
  status: PaymentStatus;
  amount: number;
  currency: PaymentCurrency;
  tranId: string;
  sessionKey?: string;
  gatewayUrl?: string;
  gatewayTransactionId?: string;
  gatewayStatus?: string;
  validationStatus?: string;
  idempotencyKey?: string;
  initiatedAt: Date;
  paidAt?: Date;
  failedAt?: Date;
  cancelledAt?: Date;
  ipnReceivedAt?: Date;
  lastIpnPayloadHash?: string;
  validationResponse?: Record<string, unknown>;
  failureReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentDocument = HydratedDocument<IPayment>;
export type PaymentModel = Model<IPayment>;
export type PaymentRecord = IPayment & { _id: Types.ObjectId };

export interface PaymentListFilters {
  parcelId?: string;
  status?: PaymentStatus;
  customerId?: string;
}

export interface PaymentPagination {
  page: number;
  limit: number;
  sortBy: "createdAt" | "updatedAt" | "paidAt" | "status" | "amount";
  sortOrder: "asc" | "desc";
}

export interface SslCommerzInitResponse {
  status?: string;
  failedreason?: string;
  sessionkey?: string;
  GatewayPageURL?: string;
  redirectGatewayURL?: string;
  [key: string]: unknown;
}

export interface SslCommerzValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string | number;
  currency?: string;
  store_amount?: string | number;
  card_type?: string;
  card_no?: string;
  bank_tran_id?: string;
  tran_date?: string;
  currency_type?: string;
  currency_amount?: string | number;
  value_a?: string;
  value_b?: string;
  value_c?: string;
  value_d?: string;
  risk_title?: string;
  risk_level?: string;
  APIConnect?: string;
  validated_on?: string;
  gw_version?: string;
  [key: string]: unknown;
}
