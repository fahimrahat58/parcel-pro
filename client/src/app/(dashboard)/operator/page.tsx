"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { useAuth } from "@/hooks/use-auth";

function OperatorOverview() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <DashboardShell
      title={`Welcome, ${user.name.split(" ")[0] || "Operator"}`}
      description="Your operator workspace is scoped to your assigned branch."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Branch assignment</CardTitle>
            <CardDescription>
              Branch access is enforced by the backend on every request.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Assigned branch ID</span>
              <span className="font-mono text-xs font-medium text-foreground">
                {user.branchId ?? "Not assigned"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Account status</span>
              <Badge variant={user.status === "active" ? "success" : "warning"}>
                {user.status}
              </Badge>
            </div>
            {!user.branchId && (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                No branch is assigned to your account. Contact an administrator to be
                assigned to an active branch.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Parcel operations</CardTitle>
            <CardDescription>
              Booking, receiving, and status updates require parcel backend endpoints.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Branch parcel queue</span>
              <Badge variant="muted">Awaiting backend</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/operator/parcels">Open branch parcels</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/operator/profile">View profile</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function OperatorDashboardPage() {
  return (
    <RoleGuard allow={["operator"]}>
      <OperatorOverview />
    </RoleGuard>
  );
}
