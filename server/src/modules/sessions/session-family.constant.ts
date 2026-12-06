export const SESSION_FAMILY_STATUSES = ["active", "revoked"] as const;
export type SessionFamilyStatus = (typeof SESSION_FAMILY_STATUSES)[number];
