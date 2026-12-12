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
import * as parcelsService from "@/services/parcels.service";
import { formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load branch summary."; }

function Stat({ label, value, loading }: { label: string; value: string | number | undefined; loading: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle></CardHeader>
      <CardContent>{loading ? <Skeleton className="h-8 w-20" /> : <p className="text-2xl font-semibold text-foreground">{value ?? "?"}</p>}</CardContent>
    </Card>
  );
}

function OperatorOverview() {
  const { user } = useAuth();
  const summary = useQuery({
    queryKey: ["operator-dashboard-summary", user?.branchId],
    queryFn: () => reportsService.getSummary({}),
    enabled: !!user?.branchId,
  });
  // Exact-metric counts use server-enforced parcel queries for branch scope.
  const receivedQ = useQuery({ queryKey: ["op-metric-received", user?.branchId], queryFn: () => parcelsService.listParcels({ status: "received_at_origin", limit: 1, page: 1 }), enabled: !!user?.branchId });
  const readyQ = useQuery({ queryKey: ["op-metric-ready", user?.branchId], queryFn: () => parcelsService.listParcels({ status: "received_at_origin", limit: 1, page: 1 }), enabled: !!user?.branchId });
  const incomingQ = useQuery({ queryKey: ["op-metric-incoming", user?.branchId], queryFn: () => parcelsService.listParcels({ view: "incoming", limit: 1, page: 1 }), enabled: !!user?.branchId });
  const outQ = useQuery({ queryKey: ["op-metric-out", user?.branchId], queryFn: () => parcelsService.listParcels({ status: "out_for_delivery", limit: 1, page: 1 }), enabled: !!user?.branchId });
  const deliveredQ = useQuery({ queryKey: ["op-metric-delivered", user?.branchId], queryFn: () => parcelsService.listParcels({ status: "delivered", limit: 1, page: 1 }), enabled: !!user?.branchId });
  const failedQ = useQuery({ queryKey: ["op-metric-failed", user?.branchId], queryFn: () => parcelsService.listParcels({ status: "delivery_failed", limit: 1, page: 1 }), enabled: !!user?.branchId });
  if (!user) return null;

  const received = receivedQ.data?.meta.total;
  const readyToSend = readyQ.data?.meta.total;
  const incoming = incomingQ.data?.meta.total;
  const outForDelivery = outQ.data?.meta.total;
  const delivered = deliveredQ.data?.meta.total;
  const failed = failedQ.data?.meta.total;

  return (
    <DashboardShell
      title={`Welcome, ${user.name.split(" ")[0] || "Operator"}`}
      description="Your branch-scoped parcel and COD overview."
      actions={<Button asChild><Link href="/operator/parcels">Open parcels</Link></Button>}
    >
      {!user.branchId && (
        <Alert variant="info" title="No branch assignment" message="Your account is missing a branch assignment. Contact an administrator." />
      )}
      {summary.isError && <Alert variant="error" title="Unable to load summary" message={err(summary.error)} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Received parcels" value={received} loading={receivedQ.isLoading} />
        <Stat label="Ready to send" value={readyToSend} loading={readyQ.isLoading} />
        <Stat label="Incoming parcels" value={incoming} loading={incomingQ.isLoading} />
        <Stat label="Out for delivery" value={outForDelivery} loading={outQ.isLoading} />
        <Stat label="Delivered" value={delivered} loading={deliveredQ.isLoading} />
        <Stat label="Failed" value={failed} loading={failedQ.isLoading} />
        <Stat label="COD collected" value={summary.data ? formatMoney(summary.data.cod.totalAmountCollected) : undefined} loading={summary.isLoading} />
        <Stat label="COD pending" value={summary.data ? formatMoney(summary.data.cod.pendingAmount) : undefined} loading={summary.isLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Quick views</CardTitle><CardDescription>Server-enforced branch-scoped parcel views for daily operations.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link href="/operator/parcels?view=at_branch">At branch now</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/operator/parcels?view=incoming">Incoming</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/operator/parcels?view=booked_here">Booked here</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/operator/parcels?view=destined_here">Destined here</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Branch context</CardTitle><CardDescription>Access is limited to your assigned branch.</CardDescription></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4"><span className="text-muted-foreground">Role</span><Badge className="capitalize">{user.role}</Badge></div>
            <div className="flex items-center justify-between gap-4"><span className="text-muted-foreground">Branch ID</span><span className="font-mono text-xs text-foreground">{user.branchId ?? "Not assigned"}</span></div>
            <div className="flex items-center justify-between gap-4"><span className="text-muted-foreground">Account status</span><Badge variant={user.status === "active" ? "success" : "warning"}>{user.status}</Badge></div>
            <p className="pt-2 text-muted-foreground">Parcel status updates and COD collection are available from the parcel list and detail pages.</p>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function OperatorDashboardPage() {
  return <RoleGuard allow={["operator"]}><OperatorOverview /></RoleGuard>;
}
