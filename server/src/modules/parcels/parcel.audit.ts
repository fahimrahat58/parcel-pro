export const PARCEL_AUDIT_ACTIONS = {
  created: "parcel.created",
  statusChanged: "parcel.status_changed",
  cancelled: "parcel.cancelled",
  codCollected: "parcel.cod_collected",
} as const;

export type ParcelAuditAction = (typeof PARCEL_AUDIT_ACTIONS)[keyof typeof PARCEL_AUDIT_ACTIONS];
