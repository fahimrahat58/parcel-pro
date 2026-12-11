"use client";
import { Suspense, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";
import { safeNextPath } from "@/lib/navigation";
import type { UserRole } from "@/types/api";
import { Skeleton } from "@/components/ui/skeleton";

function RoleGuardInner({ allow, children }: { allow: UserRole[]; children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated" || !user) {
      const next = encodeURIComponent(pathname || "/");
      const loginPath = allow.every((role) => role !== "customer")
        ? "/staff-login"
        : "/login";
      router.replace(`${loginPath}?next=${next}`);
      return;
    }
    if (!allow.includes(user.role)) {
      router.replace(`/unauthorized?from=${encodeURIComponent(pathname || "/")}`);
    }
  }, [status, user, allow, router, pathname]);

  if (status === "loading") {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (status !== "authenticated" || !user) return null;
  if (!allow.includes(user.role)) return null;
  return <>{children}</>;
}

export function RoleGuard(props: { allow: UserRole[]; children: ReactNode }) {
  return (
    <Suspense fallback={<div className="space-y-4 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>}>
      <RoleGuardInner {...props} />
    </Suspense>
  );
}

export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === "authenticated" && user) {
      // Preserve a safe ?next= deep link so the guard does not override the
      // destination the sign-in form navigates to after a successful login.
      const next =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("next")
          : null;
      router.replace(safeNextPath(next, getDefaultRoute(user.role)));
    }
  }, [status, user, router]);
  if (status === "loading") {
    return (
      <div className="mx-auto max-w-md space-y-4 p-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (status === "authenticated" && user) return null;
  return <>{children}</>;
}