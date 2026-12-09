"use client";

import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ParcelUnavailable } from "@/components/dashboard/parcel-unavailable";

function AdminParcels() {
  return (
    <DashboardShell
      title="Parcels"
      description="Platform-wide parcel visibility will be available here."
    >
      <ParcelUnavailable audience="admin" />
    </DashboardShell>
  );
}

export default function AdminParcelsPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <AdminParcels />
    </RoleGuard>
  );
}
