export const PAYMENT_PROVIDERS = ["sslcommerz"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_PURPOSES = ["parcel_prepaid"] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

export const PAYMENT_STATUSES = [
  "initiated",
  "pending",
  "validating",
  "paid",
  "failed",
  "cancelled",
  "expired",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const TERMINAL_PAYMENT_STATUSES = ["paid", "failed", "cancelled", "expired"] as const;

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  initiated: "Initiated",
  pending: "Pending",
  validating: "Validating",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
  expired: "Expired",
};

export const PAYMENT_CURRENCY = "BDT" as const;
export type PaymentCurrency = typeof PAYMENT_CURRENCY;

export const SSLCOMMERZ_SUCCESS_STATUSES = new Set(["VALID", "VALIDATED"]);

export const PAYMENT_AUDIT_ACTIONS = {
  initiated: "payment.initiated",
  verified: "payment.verified",
  failed: "payment.failed",
  cancelled: "payment.cancelled",
  invalidNotification: "payment.invalid_notification",
} as const;

export type PaymentAuditAction = (typeof PAYMENT_AUDIT_ACTIONS)[keyof typeof PAYMENT_AUDIT_ACTIONS];
