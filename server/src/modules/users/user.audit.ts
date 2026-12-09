export const USER_AUDIT_ACTIONS = {
  created: "user.created",
  statusChanged: "user.status_changed",
  branchAssigned: "user.branch_assigned",
  roleChanged: "user.role_changed",
} as const;

export type UserAuditAction = (typeof USER_AUDIT_ACTIONS)[keyof typeof USER_AUDIT_ACTIONS];
