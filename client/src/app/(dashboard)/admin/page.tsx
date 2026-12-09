"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Package,
  ShieldCheck,
  UserCog,
  UserRound,
  Users,
} from "lucide-react";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import * as branchesService from "@/services/branches.service";
import * as usersService from "@/services/users.service";

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "Unable to load summary.";
}

function AdminOverview() {
  const { user } = useAuth();

  const usersQuery = useQuery({
    queryKey: ["admin-overview-users"],
    queryFn: () => usersService.listUsers({ page: 1, limit: 1 }),
  });
  const operatorsQuery = useQuery({
    queryKey: ["admin-overview-operators"],
    queryFn: () => usersService.listUsers({ page: 1, limit: 1, role: "operator" }),
  });
  const branchesQuery = useQuery({
    queryKey: ["admin-overview-branches"],
    queryFn: () => branchesService.listBranches({ page: 1, limit: 1, isActive: true }),
  });

  const hasError = usersQuery.isError || operatorsQuery.isError || branchesQuery.isError;

  const stats = [
    {
      label: "Total users",
      value: usersQuery.data?.meta.total,
      isLoading: usersQuery.isLoading,
      icon: Users,
      href: "/admin/users",
    },
    {
      label: "Operators",
      value: operatorsQuery.data?.meta.total,
      isLoading: operatorsQuery.isLoading,
      icon: UserCog,
      href: "/admin/users",
    },
    {
      label: "Active branches",
      value: branchesQuery.data?.meta.total,
      isLoading: branchesQuery.isLoading,
      icon: Building2,
      href: "/admin/branches",
    },
  ];

  return (
    <DashboardShell
      title={`Administrator overview`}
      description={
        user
          ? `Signed in as ${user.name}. Manage platform users, branches, and configuration.`
          : "Manage platform users, branches, and configuration."
      }
    >
      {hasError && (
        <Alert
          variant="error"
          title="Some summary data could not be loaded"
          message={
            errorMessage(usersQuery.error ?? operatorsQuery.error ?? branchesQuery.error)
          }
        />
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                {stat.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-semibold text-foreground">
                    {stat.value ?? "—"}
                  </p>
                )}
                <Button asChild variant="link" className="mt-2 h-auto p-0 text-xs">
                  <Link href={stat.href}>Manage</Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>User management</CardTitle>
            <CardDescription>
              Create admin-managed staff accounts, update account status, and assign
              operators to branches.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/admin/users">
                <Users className="h-4 w-4" aria-hidden="true" /> Open users
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/users">
                <UserRound className="h-4 w-4" aria-hidden="true" /> Create staff user
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Branch management</CardTitle>
            <CardDescription>
              Create branches, keep contact details current, and activate or deactivate
              branches used for operator assignment.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/admin/branches">
                <Building2 className="h-4 w-4" aria-hidden="true" /> Open branches
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/branches">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Manage status
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Parcels</CardTitle>
            <CardDescription>
              Parcel oversight depends on backend parcel endpoints that are not part of
              this build.
            </CardDescription>
          </div>
          <Badge variant="muted">Awaiting backend</Badge>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/admin/parcels">
              <Package className="h-4 w-4" aria-hidden="true" /> View parcel page
            </Link>
          </Button>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

export default function AdminDashboardPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <AdminOverview />
    </RoleGuard>
  );
}
