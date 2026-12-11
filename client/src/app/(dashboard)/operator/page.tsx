"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { useAuth } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import * as reportsService from "@/services/reports.service";
import { formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load branch summary."; }

function OperatorOverview() {
  const { user } = useAuth();
  const summary = useQuery({
    queryKey: ["operator-dashboard-summary", user?.branchId],
    queryFn: () => reportsService.getSummary({}),
    enabled: !!user?.branchId,
  });
  if (!user) return null;

  return (
    <DashboardShell
      title={`Welcome, ${user.name.split(" ")[0] || "Operator"}`}
      description="Your operator workspace is scoped to your assigned branch."
    >
      {summary.isError && <Alert variant="error" title="Branch summary unavailable" message={err(summary.error)} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Branch parcels</CardTitle></CardHeader><CardContent>{!user.branchId ? <p className="text-sm text-muted-foreground">No branch</p> : summary.isLoading ? <Skeleton className="h-8 w-16" /> : <p className="text-2xl font-semibold">{summary.data?.parcels.total ?? "?"}</p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Delivered</CardTitle></CardHeader><CardContent>{!user.branchId ? <p className="text-sm text-muted-foreground">No branch</p> : summary.isLoading ? <Skeleton className="h-8 w-16" /> : <p className="text-2xl font-semibold">{summary.data?.parcels.delivered ?? "?"}</p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">COD collected</CardTitle></CardHeader><CardContent>{!user.branchId ? <p className="text-sm text-muted-foreground">No branch</p> : summary.isLoading ? <Skeleton className="h-8 w-20" /> : <p className="text-2xl font-semibold">{summary.data ? formatMoney(summary.data.cod.totalAmountCollected) : "?"}</p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">COD pending</CardTitle></CardHeader><CardContent>{!user.branchId ? <p className="text-sm text-muted-foreground">No branch</p> : summary.isLoading ? <Skeleton className="h-8 w-20" /> : <p className="text-2xl font-semibold">{summary.data ? formatMoney(summary.data.cod.pendingAmount) : "?"}</p>}</CardContent></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Branch assignment</CardTitle>
            <CardDescription>Branch access is enforced by the backend on every request.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Assigned branch ID</span>
              <span className="font-mono text-xs font-medium text-foreground">{user.branchId ?? "Not assigned"}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Account status</span>
              <Badge variant={user.status === "active" ? "success" : "warning"}>{user.status}</Badge>
            </div>
            {!user.branchId && (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                No branch is assigned to your account. Contact an administrator to be assigned to an active branch.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Operations</CardTitle>
            <CardDescription>Manage branch parcels and review branch-scoped reports.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button asChild><Link href="/operator/parcels">Open branch parcels</Link></Button>
              <Button asChild variant="outline"><Link href="/operator/reports">Branch reports</Link></Button>
              <Button asChild variant="outline"><Link href="/operator/profile">View profile</Link></Button>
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
