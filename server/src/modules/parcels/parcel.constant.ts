export const PARCEL_STATUSES = [
  "booked",
  "received_at_origin",
  "in_transit",
  "received_at_destination",
  "out_for_delivery",
  "delivered",
  "delivery_failed",
  "cancelled",
] as const;

export type ParcelStatus = (typeof PARCEL_STATUSES)[number];

export const TERMINAL_PARCEL_STATUSES = ["delivered", "cancelled"] as const;
export type TerminalParcelStatus = (typeof TERMINAL_PARCEL_STATUSES)[number];

export const PARCEL_STATUS_LABELS: Record<ParcelStatus, string> = {
  booked: "Booked",
  received_at_origin: "Received at origin",
  in_transit: "In transit",
  received_at_destination: "Received at destination",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  delivery_failed: "Delivery failed",
  cancelled: "Cancelled",
};

/**
 * Forward workflow transitions only. Cancellation is handled by the dedicated
 * cancel endpoint because it carries role- and status-specific business rules.
 */
export const FORWARD_STATUS_TRANSITIONS: Record<ParcelStatus, readonly ParcelStatus[]> = {
  booked: ["received_at_origin"],
  // Same-origin/destination exception: allow direct dispatch from origin receipt.
  received_at_origin: ["in_transit", "out_for_delivery"],
  in_transit: ["received_at_destination"],
  received_at_destination: ["out_for_delivery"],
  out_for_delivery: ["delivered", "delivery_failed"],
  delivery_failed: ["out_for_delivery"],
  delivered: [],
  cancelled: [],
};

export const PARCEL_PAYMENT_TYPES = ["prepaid", "cod"] as const;
export type ParcelPaymentType = (typeof PARCEL_PAYMENT_TYPES)[number];

export const PARCEL_PAYMENT_STATUSES = ["unpaid", "pending", "paid", "failed", "refunded"] as const;
export type ParcelPaymentStatus = (typeof PARCEL_PAYMENT_STATUSES)[number];

export const PARCEL_COD_STATUSES = ["not_applicable", "pending", "collected", "cancelled"] as const;
export type ParcelCodStatus = (typeof PARCEL_COD_STATUSES)[number];

export const COD_RECORD_STATUSES = ["pending", "collected", "cancelled"] as const;
export type CodRecordStatus = (typeof COD_RECORD_STATUSES)[number];

export const PARCEL_TYPES = ["document", "parcel", "fragile", "electronics", "other"] as const;
export type ParcelType = (typeof PARCEL_TYPES)[number];

export const PARCEL_EVENT_TYPES = [
  "created",
  "status_changed",
  "cancelled",
  "cod_collected",
  "payment_updated",
] as const;
export type ParcelEventType = (typeof PARCEL_EVENT_TYPES)[number];

export const PARCEL_EVENT_SOURCES = ["system", "customer", "operator", "admin"] as const;
export type ParcelEventSource = (typeof PARCEL_EVENT_SOURCES)[number];

export const PARCEL_LIST_SORT_FIELDS = [
  "createdAt",
  "updatedAt",
  "status",
  "trackingId",
  "deliveryCharge",
] as const;
export type ParcelListSortField = (typeof PARCEL_LIST_SORT_FIELDS)[number];

export const PARCEL_PRICING = {
  sameDistrictBaseCharge: 60,
  otherRouteBaseCharge: 120,
  additionalKgCharge: 20,
  maxWeightKg: 50,
  maxCodAmount: 1_000_000,
  currency: "BDT",
} as const;

export const PARCEL_DHAKA_DISTRICT = "dhaka";
