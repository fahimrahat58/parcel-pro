"use client";

import Link from "next/link";
import { Package, UserCircle } from "lucide-react";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";

function CustomerOverview() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <DashboardShell
      title={`Welcome, ${user.name.split(" ")[0] || "Customer"}`}
      description="Manage your account and keep track of your parcels."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Your authenticated customer profile.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium text-foreground">{user.name}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Email</span>
              <span className="font-medium text-foreground">{user.email}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Role</span>
              <Badge variant="default">Customer</Badge>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Status</span>
              <Badge variant={user.status === "active" ? "success" : "warning"}>
                {user.status}
              </Badge>
            </div>
            <div className="pt-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/dashboard/profile">
                  <UserCircle className="h-4 w-4" aria-hidden="true" /> View profile
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>My parcels</CardTitle>
              <CardDescription>
                Your parcel bookings and tracking history will appear here.
              </CardDescription>
            </div>
            <Badge variant="muted">Awaiting backend</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="rounded-lg border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              Parcel listing is not available yet because the parcel backend API has not
              been delivered. This dashboard is ready to integrate with it.
            </p>
            <Button asChild variant="outline">
              <Link href="/dashboard/parcels">
                <Package className="h-4 w-4" aria-hidden="true" /> View parcel page
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function CustomerDashboardPage() {
  return (
    <RoleGuard allow={["customer"]}>
      <CustomerOverview />
    </RoleGuard>
  );
}
