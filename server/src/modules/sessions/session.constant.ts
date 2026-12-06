export const SESSION_REVOKE_REASONS = [
  "logout",
  "rotation",
  "reuse_detected",
  "suspended",
  "password_reset",
  "admin_action",
  "deactivated",
  "logout_all",
] as const;

export type SessionRevokeReason = (typeof SESSION_REVOKE_REASONS)[number];
