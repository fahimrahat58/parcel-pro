import type { HydratedDocument, Model } from "mongoose";

export interface IBranch {
  name: string;
  code: string;
  address: string;
  district?: string;
  area?: string;
  phone?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type BranchDocument = HydratedDocument<IBranch>;
export type BranchModel = Model<IBranch>;

export interface BranchListFilters {
  isActive?: boolean;
  district?: string;
  search?: string;
}

export interface BranchPagination {
  page: number;
  limit: number;
  sortBy: "createdAt" | "updatedAt" | "name" | "code" | "district" | "area";
  sortOrder: "asc" | "desc";
}
