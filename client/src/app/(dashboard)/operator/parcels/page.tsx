"use client";

import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ParcelUnavailable } from "@/components/dashboard/parcel-unavailable";

function OperatorParcels() {
  return (
    <DashboardShell
      title="Branch parcels"
      description="Parcels assigned to your branch will be handled here."
    >
      <ParcelUnavailable audience="operator" />
    </DashboardShell>
  );
}

export default function OperatorParcelsPage() {
  return (
    <RoleGuard allow={["operator"]}>
      <OperatorParcels />
    </RoleGuard>
  );
}
