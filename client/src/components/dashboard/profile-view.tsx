"use client";
import { useState } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import type { ReactNode } from "react";

function ProfileView({ title, description }: { title: string; description: string }) {
  const { user, logout, logoutAll } = useAuth();
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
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

  const handleLogoutAll = async () => {
    setSessionError(null);
    setLoggingOutAll(true);
    try {
      await logoutAll();
    } catch {
      setSessionError("Could not confirm sign-out on all devices. Local session was cleared.");
    } finally {
      setLoggingOutAll(false);
    }
  };

  return (
    <DashboardShell title={title} description={description}>
      <div className="space-y-6 max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>Profile details</CardTitle>
            <CardDescription>Information from your authenticated account. Profile editing is not available in this phase; contact an administrator for account changes.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              {rows.map(([label, value]) => (
                <div key={label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-medium text-foreground break-all sm:text-right">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Session security</CardTitle>
            <CardDescription>Manage active sessions for this account.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {sessionError && <Alert variant="error" message={sessionError} />}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => void logout()}>Sign out this device</Button>
              <Button variant="default" className="bg-red-600 hover:bg-red-700" disabled={loggingOutAll} onClick={() => void handleLogoutAll()}>
                {loggingOutAll ? "Signing out..." : "Sign out all devices"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">&ldquo;Sign out all devices&rdquo; invalidates active sessions on other devices. You will need to sign in again.</p>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}

export function CustomerProfile() { return <ProfileView title="Profile" description="Your customer account details." />; }
export function OperatorProfile() { return <ProfileView title="Profile" description="Your operator account details." />; }
export function AdminProfile() { return <ProfileView title="Profile" description="Your administrator account details." />; }
