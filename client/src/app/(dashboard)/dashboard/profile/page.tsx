"use client";
import { RoleGuard } from "@/components/auth/guards";
import { CustomerProfile } from "@/components/dashboard/profile-view";
export default function CustomerProfilePage() { return <RoleGuard allow={["customer"]}><CustomerProfile /></RoleGuard>; }