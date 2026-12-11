export const AUDIT_ENTITY_TYPES = [
  "user",
  "auth_session",
  "auth",
  "password_reset",
  "branch",
  "parcel",
  "payment",
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
