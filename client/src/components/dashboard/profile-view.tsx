"use client";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { ReactNode } from "react";

function ProfileView({ title, description }: { title: string; description: string }) {
  const { user } = useAuth();
  if (!user) return null;
  const rows: Array<[string, ReactNode]> = [
    ["Name", user.name],
    ["Email", user.email],
    ["Phone", user.phone || "—"],
    ["Role", <Badge key="role" variant="default" className="capitalize">{user.role}</Badge>],
    ["Status", <Badge key="status" variant={user.status === "active" ? "success" : "warning"}>{user.status}</Badge>],
    ["Branch", user.branchId ? user.branchId : "—"],
    ["Email verified", user.isEmailVerified ? "Yes" : "No"],
    ["Password change required", user.mustChangePassword ? "Yes" : "No"],
  ];
  return (
    <DashboardShell title={title} description={description}>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Profile details</CardTitle>
          <CardDescription>Information from your authenticated account.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-border">
            {rows.map(([label, value]) => (
              <div key={label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-sm font-medium text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

export function CustomerProfile() { return <ProfileView title="Profile" description="Your customer account details." />; }
export function OperatorProfile() { return <ProfileView title="Profile" description="Your operator account details." />; }
export function AdminProfile() { return <ProfileView title="Profile" description="Your administrator account details." />; }