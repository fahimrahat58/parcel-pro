"use client";

import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ParcelUnavailable } from "@/components/dashboard/parcel-unavailable";

function CustomerParcels() {
  return (
    <DashboardShell
      title="My parcels"
      description="View and track parcels associated with your account."
    >
      <ParcelUnavailable audience="customer" />
    </DashboardShell>
  );
}

export default function CustomerParcelsPage() {
  return (
    <RoleGuard allow={["customer"]}>
      <CustomerParcels />
    </RoleGuard>
  );
}
