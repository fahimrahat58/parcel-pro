"use client";

import Link from "next/link";
import { CreditCard, Package, Plus, Search, UserCircle } from "lucide-react";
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
      description="Book parcels, track deliveries, and manage prepaid payments."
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
          <CardHeader>
            <CardTitle>Parcel actions</CardTitle>
            <CardDescription>
              Book a parcel, review your bookings, and check payment status.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Delivery charges are calculated by the server. Prepaid parcels can be paid through SSLCommerz after booking, and final payment status is confirmed by the backend.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/dashboard/parcels/new">
                  <Plus className="h-4 w-4" aria-hidden="true" /> Book parcel
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/parcels">
                  <Package className="h-4 w-4" aria-hidden="true" /> My parcels
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/payments">
                  <CreditCard className="h-4 w-4" aria-hidden="true" /> Payments
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/track">
                  <Search className="h-4 w-4" aria-hidden="true" /> Public tracking
                </Link>
              </Button>
            </div>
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
