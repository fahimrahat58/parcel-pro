export const BRANCH_STATUSES = ["active", "inactive"] as const;
export type BranchStatus = (typeof BRANCH_STATUSES)[number];

// Branches are active/inactive via isActive boolean in DB design.
// Status endpoint maps to isActive for API ergonomics.
export const BRANCH_SORT_FIELDS = ["createdAt", "updatedAt", "name", "code", "district", "area"] as const;
export type BranchSortField = (typeof BRANCH_SORT_FIELDS)[number];
