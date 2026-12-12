export type UserRole = "customer" | "operator" | "admin";
export type UserStatus = "active" | "suspended" | "deactivated";
export type AuthProvider = "local" | "google";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: UserStatus;
  branchId?: string;
  authProviders: AuthProvider[];
  isEmailVerified: boolean;
  mustChangePassword: boolean;
  lastLoginAt?: string;
  profileImageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  message?: string;
}

export interface AuthPayload {
  accessToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  user: AuthUser;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  pages?: number;
  totalPages?: number;
  sortBy: string;
  sortOrder: "asc" | "desc";
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string;
  district?: string;
  area?: string;
  phone?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBranch {
  id: string;
  name: string;
  code: string;
  district?: string;
  area?: string;
  address?: string;
}

export type AdminUser = AuthUser;

export type ParcelStatus =
  | "booked"
  | "received_at_origin"
  | "in_transit"
  | "received_at_destination"
  | "out_for_delivery"
  | "delivered"
  | "delivery_failed"
  | "cancelled";

export type ParcelPaymentType = "prepaid" | "cod";
export type ParcelPaymentStatus = "unpaid" | "pending" | "paid" | "failed" | "refunded";
export type ParcelCodStatus = "not_applicable" | "pending" | "collected" | "cancelled";
export type ParcelType = "document" | "parcel" | "fragile" | "electronics" | "other";

export interface ParcelContact { name: string; phone: string; address: string; }
export interface ParcelBranchSummary { id: string; name: string; code: string; district?: string; area?: string; }

export interface Parcel {
  id: string;
  trackingId: string;
  customerId: string;
  createdByUserId: string;
  originBranchId: string;
  destinationBranchId: string;
  currentBranchId: string;
  originBranch?: ParcelBranchSummary;
  destinationBranch?: ParcelBranchSummary;
  currentBranch?: ParcelBranchSummary;
  sender: ParcelContact;
  receiver: ParcelContact;
  parcelType: ParcelType;
  weightKg: number;
  deliveryCharge: number;
  codAmount: number;
  totalCollectableAmount: number;
  currency: "BDT";
  paymentType: ParcelPaymentType;
  paymentStatus: ParcelPaymentStatus;
  codStatus: ParcelCodStatus;
  status: ParcelStatus;
  statusLabel: string;
  deliveryAttemptCount: number;
  lastDeliveryAttemptAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
  allowedActions?: { allowedNextStatuses: ParcelStatus[]; canCancel: boolean; canCollectCod: boolean; canInitiatePayment?: boolean };
}

export interface ParcelEvent {
  id: string;
  type: "created" | "status_changed" | "cancelled" | "cod_collected" | "payment_updated";
  fromStatus?: ParcelStatus;
  toStatus?: ParcelStatus;
  note?: string;
  source: "system" | "customer" | "operator" | "admin";
  actorRole?: string;
  occurredAt: string;
}

export interface CodRecord {
  id: string;
  parcelId: string;
  branchId: string;
  amountDue: number;
  amountCollected: number;
  currency: "BDT";
  status: "pending" | "collected" | "cancelled";
  collectedByUserId?: string;
  collectedAt?: string;
}

export interface ParcelQuote {
  baseCharge: number;
  additionalWeightUnits: number;
  additionalCharge: number;
  deliveryCharge: number;
  currency: "BDT";
  originBranch: ParcelBranchSummary;
  destinationBranch: ParcelBranchSummary;
}

export interface PublicTracking {
  trackingId: string;
  status: ParcelStatus;
  statusLabel: string;
  bookingDate: string;
  estimatedDeliveryDate?: string;
  originBranch?: { name: string; district?: string; area?: string };
  destinationBranch?: { name: string; district?: string; area?: string };
  currentBranch?: { name: string; district?: string; area?: string };
  timeline: Array<{ type: string; status?: ParcelStatus; statusLabel?: string; occurredAt: string }>;
  updatedAt: string;
}


export type PaymentStatus = "initiated" | "pending" | "validating" | "paid" | "failed" | "cancelled" | "expired";

export interface Payment {
  id: string;
  parcelId: string;
  customerId: string;
  provider: "sslcommerz";
  purpose: "parcel_prepaid";
  status: PaymentStatus;
  statusLabel: string;
  amount: number;
  currency: "BDT";
  tranId: string;
  gatewayTransactionId?: string;
  gatewayStatus?: string;
  validationStatus?: string;
  initiatedAt: string;
  paidAt?: string;
  failedAt?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentInitiationResult {
  payment: Payment;
  gatewayUrl?: string;
}

export type ReportScope = { type: "global" } | { type: "branch"; branchId: string };
export interface ReportRange { from?: string; to?: string }

export interface SummaryReport {
  range: ReportRange;
  scope: ReportScope;
  parcels: { total: number; byStatus: Record<string, number>; delivered: number; inTransit: number; cancelled: number };
  cod: { totalRecords: number; totalAmountDue: number; totalAmountCollected: number; pendingCount: number; collectedCount: number; pendingAmount: number };
  payments?: { total: number; paidCount: number; pendingCount: number; failedCount: number; cancelledCount: number; totalPaidAmount: number; pendingAmount: number };
}

export interface ParcelReport {
  range: ReportRange; scope: ReportScope; total: number;
  items: Array<{ status: ParcelStatus; paymentType: ParcelPaymentType; count: number }>;
}
export interface CodReport {
  range: ReportRange; scope: ReportScope;
  totals: { count: number; amountDue: number; amountCollected: number; pendingAmount: number };
  items: Array<{ status: string; count: number; amountDue: number; amountCollected: number; pendingAmount: number }>;
}
export interface PaymentReport {
  range: ReportRange; scope: { type: "global" };
  totals: { count: number; amount: number; paidAmount: number };
  items: Array<{ status: PaymentStatus; count: number; amount: number }>;
}

export interface AuditLog {
  id: string;
  action: string;
  actorUserId?: string;
  actorRole?: string;
  entityType: string;
  entityId: string;
  branchId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}
