export const BRANCH_AUDIT_ACTIONS = {
  created: "branch.created",
  updated: "branch.updated",
  statusChanged: "branch.status_changed",
} as const;

export type BranchAuditAction = (typeof BRANCH_AUDIT_ACTIONS)[keyof typeof BRANCH_AUDIT_ACTIONS];