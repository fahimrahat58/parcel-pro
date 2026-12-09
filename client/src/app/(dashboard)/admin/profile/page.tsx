"use client";
import { RoleGuard } from "@/components/auth/guards";
import { AdminProfile } from "@/components/dashboard/profile-view";
export default function AdminProfilePage() { return <RoleGuard allow={["admin"]}><AdminProfile /></RoleGuard>; }