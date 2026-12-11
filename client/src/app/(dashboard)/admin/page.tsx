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
  const operatorsQuery = useQuery({ queryKey: ["admin-overview-operators"], queryFn: () => usersService.listUsers({ page: 1, limit: 1, role: "operator" }) });
  const branchesQuery = useQuery({ queryKey: ["admin-overview-branches"], queryFn: () => branchesService.listBranches({ page: 1, limit: 1, isActive: true }) });
  const summaryQuery = useQuery({ queryKey: ["admin-dashboard-summary"], queryFn: () => reportsService.getSummary({}) });

  const stats = [
    { label: "Total users", value: usersQuery.data?.meta.total, loading: usersQuery.isLoading, icon: Users, href: "/admin/users" },
    { label: "Operators", value: operatorsQuery.data?.meta.total, loading: operatorsQuery.isLoading, icon: UserCog, href: "/admin/users" },
    { label: "Active branches", value: branchesQuery.data?.meta.total, loading: branchesQuery.isLoading, icon: Building2, href: "/admin/branches" },
  ];

  return (
    <DashboardShell
      title="Administrator overview"
      description={user ? `Signed in as ${user.name}. Live platform metrics and management.` : "Manage platform users, branches, and operations."}
    >
      {(usersQuery.isError || operatorsQuery.isError || branchesQuery.isError) && (
        <Alert variant="error" title="Some directory data could not be loaded" message={errorMessage(usersQuery.error ?? operatorsQuery.error ?? branchesQuery.error)} />
      )}
      {summaryQuery.isError && <Alert variant="error" title="Report summary unavailable" message={errorMessage(summaryQuery.error)} />}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => { const Icon = stat.icon; return (
          <Card key={stat.label}><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{stat.label}</CardTitle><Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /></CardHeader><CardContent>{stat.loading ? <Skeleton className="h-8 w-16" /> : <p className="text-2xl font-semibold text-foreground">{stat.value ?? "?"}</p>}<Button asChild variant="link" className="mt-2 h-auto p-0 text-xs"><Link href={stat.href}>Manage</Link></Button></CardContent></Card>
        ); })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Total parcels</CardTitle></CardHeader><CardContent>{summaryQuery.isLoading ? <Skeleton className="h-8 w-20" /> : <p className="text-2xl font-semibold">{summaryQuery.data?.parcels.total ?? "?"}</p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Delivered parcels</CardTitle></CardHeader><CardContent>{summaryQuery.isLoading ? <Skeleton className="h-8 w-20" /> : <p className="text-2xl font-semibold">{summaryQuery.data?.parcels.delivered ?? "?"}</p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">COD collected</CardTitle></CardHeader><CardContent>{summaryQuery.isLoading ? <Skeleton className="h-8 w-24" /> : <p className="text-2xl font-semibold">{summaryQuery.data ? formatMoney(summaryQuery.data.cod.totalAmountCollected) : "?"}</p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Prepaid paid (gateway)</CardTitle></CardHeader><CardContent>{summaryQuery.isLoading ? <Skeleton className="h-8 w-24" /> : <p className="text-2xl font-semibold">{summaryQuery.data?.payments ? formatMoney(summaryQuery.data.payments.totalPaidAmount) : "?"}</p>}</CardContent></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Reports</CardTitle><CardDescription>Global parcel, COD, and payment reports from real data.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild><Link href="/admin/reports"><FileText className="h-4 w-4" aria-hidden="true" /> Open reports</Link></Button>
            <Button asChild variant="outline"><Link href="/admin/audit-logs"><ScrollText className="h-4 w-4" aria-hidden="true" /> Audit logs</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>User & branch management</CardTitle><CardDescription>Manage users and branch configuration.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/admin/users"><Users className="h-4 w-4" aria-hidden="true" /> Users</Link></Button>
            <Button asChild variant="outline"><Link href="/admin/branches"><Building2 className="h-4 w-4" aria-hidden="true" /> Branches</Link></Button>
            <Button asChild variant="outline"><Link href="/admin/parcels"><Package className="h-4 w-4" aria-hidden="true" /> Parcels</Link></Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div><CardTitle>Security / audit</CardTitle><CardDescription>Audit logs are append-only and admin-only.</CardDescription></div>
          <Badge variant="muted">Phase 06</Badge>
        </CardHeader>
        <CardContent><Button asChild variant="outline"><Link href="/admin/audit-logs"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> View audit logs</Link></Button></CardContent>
      </Card>
    </DashboardShell>
  );
}

export default function AdminDashboardPage() {
  return (<RoleGuard allow={["admin"]}><AdminOverview /></RoleGuard>);
}
