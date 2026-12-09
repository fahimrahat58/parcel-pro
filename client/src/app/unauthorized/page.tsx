"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";

function UnauthorizedContent() {
  const { status, user } = useAuth();
  const search = useSearchParams();
  const from = search.get("from");
  const home = user ? getDefaultRoute(user.role) : "/login";
  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-md">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-red-50 p-2 text-red-700"><ShieldX className="h-5 w-5" aria-hidden="true" /></div>
              <div>
                <CardTitle>Access denied</CardTitle>
                <CardDescription>You do not have permission to view this page.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {from && <p className="text-sm text-muted-foreground">Requested path: <span className="font-mono text-foreground">{from}</span></p>}
            <div className="flex gap-3">
              <Button asChild><Link href={home}>{user ? "Go to dashboard" : "Sign in"}</Link></Button>
              <Button asChild variant="outline"><Link href="/">Home</Link></Button>
            </div>
            {status === "authenticated" && user && (
              <p className="text-xs text-muted-foreground">Signed in as {user.email} ({user.role}).</p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function UnauthorizedPage() {
  return <Suspense fallback={<main className="min-h-screen bg-background" />}><UnauthorizedContent /></Suspense>;
}