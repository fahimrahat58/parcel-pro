"use client";
import { RoleGuard } from "@/components/auth/guards";
import { OperatorProfile } from "@/components/dashboard/profile-view";
export default function OperatorProfilePage() { return <RoleGuard allow={["operator"]}><OperatorProfile /></RoleGuard>; }