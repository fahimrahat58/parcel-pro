"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, FileText, Package, ScrollText, ShieldCheck, UserCog, Users } from "lucide-react";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import * as branchesService from "@/services/branches.service";
import * as usersService from "@/services/users.service";
import * as reportsService from "@/services/reports.service";
import { formatMoney } from "@/components/parcels/parcel-ui";

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "Unable to load data.";
}

function AdminOverview() {
  const { user } = useAuth();
  const usersQuery = useQuery({ queryKey: ["admin-overview-users"], queryFn: () => usersService.listUsers({ page: 1, limit: 1 }) });
  const customersQuery = useQuery({ queryKey: ["admin-overview-customers"], queryFn: () => usersService.listUsers({ page: 1, limit: 1, role: "customer" }) });
  const operatorsQuery = useQuery({ queryKey: ["admin-overview-operators"], queryFn: () => usersService.listUsers({ page: 1, limit: 1, role: "operator" }) });
  const branchesQuery = useQuery({ queryKey: ["admin-overview-branches"], queryFn: () => branchesService.listBranches({ page: 1, limit: 1 }) });
  const summaryQuery = useQuery({ queryKey: ["admin-overview-summary"], queryFn: () => reportsService.getSummary({}) });

  if (!user) return null;

  const byStatus = summaryQuery.data?.parcels.byStatus ?? {};
  const inTransit = (byStatus.received_at_origin ?? 0) + (byStatus.in_transit ?? 0) + (byStatus.received_at_destination ?? 0) + (byStatus.out_for_delivery ?? 0);
  const failed = byStatus.delivery_failed ?? 0;

  return (
    <DashboardShell
      title="Admin overview"
      description="System-wide operational, COD, and prepaid payment metrics from server-side reports."
      actions={<Button asChild variant="outline"><Link href="/admin/reports">Open reports</Link></Button>}
    >
      {(usersQuery.isError || branchesQuery.isError || summaryQuery.isError) && (
        <Alert variant="info" title="Some data could not be loaded" message={errorMessage(usersQuery.error || branchesQuery.error || summaryQuery.error)} />
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" aria-label="Admin summary">
        <StatCard title="Total customers" value={customersQuery.data?.meta.total} loading={customersQuery.isLoading} icon={Users} />
        <StatCard title="Total operators" value={operatorsQuery.data?.meta.total} loading={operatorsQuery.isLoading} icon={UserCog} />
        <StatCard title="Total branches" value={branchesQuery.data?.meta.total} loading={branchesQuery.isLoading} icon={Building2} />
        <StatCard title="Total parcels" value={summaryQuery.data?.parcels.total} loading={summaryQuery.isLoading} icon={Package} />
        <StatCard title="In transit" value={inTransit} loading={summaryQuery.isLoading} icon={Package} />
        <StatCard title="Delivered" value={summaryQuery.data?.parcels.delivered} loading={summaryQuery.isLoading} icon={Package} />
        <StatCard title="Failed parcels" value={failed} loading={summaryQuery.isLoading} icon={Package} />
        <StatCard title="Prepaid revenue" value={summaryQuery.data ? formatMoney(summaryQuery.data.payments?.totalPaidAmount ?? 0) : undefined} loading={summaryQuery.isLoading} icon={FileText} />
        <StatCard title="Pending prepaid" value={summaryQuery.data ? formatMoney(summaryQuery.data.payments?.pendingAmount ?? 0) : undefined} loading={summaryQuery.isLoading} icon={FileText} />
        <StatCard title="COD collected" value={summaryQuery.data ? formatMoney(summaryQuery.data.cod.totalAmountCollected) : undefined} loading={summaryQuery.isLoading} icon={FileText} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Admin actions</CardTitle><CardDescription>Common management tasks.</CardDescription></CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            <Button asChild variant="outline" className="justify-start"><Link href="/admin/branches"><Building2 className="h-4 w-4" />Manage branches</Link></Button>
            <Button asChild variant="outline" className="justify-start"><Link href="/admin/users"><Users className="h-4 w-4" />Manage users</Link></Button>
            <Button asChild variant="outline" className="justify-start"><Link href="/admin/parcels"><Package className="h-4 w-4" />View parcels</Link></Button>
            <Button asChild variant="outline" className="justify-start"><Link href="/admin/payments"><FileText className="h-4 w-4" />Payment visibility</Link></Button>
            <Button asChild variant="outline" className="justify-start"><Link href="/admin/reports"><FileText className="h-4 w-4" />View reports</Link></Button>
            <Button asChild variant="outline" className="justify-start"><Link href="/admin/audit-logs"><ScrollText className="h-4 w-4" />Audit logs</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Session</CardTitle><CardDescription>Current admin context.</CardDescription></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row label="Name" value={user.name} />
            <Row label="Role" value={<Badge className="capitalize">{user.role}</Badge>} />
            <Row label="Status" value={<Badge variant="success">{user.status}</Badge>} />
            <Row label="Email" value={user.email} />
            <div className="pt-2 text-muted-foreground flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 text-primary" />Admin-only pages are protected by role and active-status checks on the backend.</div>
          </CardContent>
        </Card>
      </section>
    </DashboardShell>
  );
}

function StatCard({ title, value, loading, icon: Icon }: { title: string; value: number | string | undefined; loading: boolean; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </CardHeader>
      <CardContent>{loading ? <Skeleton className="h-8 w-16" /> : <p className="text-2xl font-semibold text-foreground">{value ?? "?"}</p>}</CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4"><span className="text-muted-foreground">{label}</span><span className="font-medium text-foreground">{value}</span></div>;
}

export default function AdminDashboardPage() {
  return <RoleGuard allow={["admin"]}><AdminOverview /></RoleGuard>;
}
