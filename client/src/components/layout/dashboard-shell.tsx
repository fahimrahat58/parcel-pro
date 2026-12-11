"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ComponentType, type ReactNode } from "react";
import { Menu, X, LogOut, Package, LayoutDashboard, Users, Building2, Truck, UserCircle, MapPin, ShieldCheck, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/api";

type NavItem = { href: string; label: string; icon: ComponentType<{ className?: string }>; roles: UserRole[] };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, roles: ["customer"] },
  { href: "/dashboard/parcels", label: "My Parcels", icon: Package, roles: ["customer"] },
  { href: "/dashboard/payments", label: "Payments", icon: CreditCard, roles: ["customer"] },
  { href: "/dashboard/profile", label: "Profile", icon: UserCircle, roles: ["customer"] },
  { href: "/operator", label: "Overview", icon: LayoutDashboard, roles: ["operator"] },
  { href: "/operator/parcels", label: "Branch Parcels", icon: Package, roles: ["operator"] },
  { href: "/operator/reports", label: "Reports", icon: LayoutDashboard, roles: ["operator"] },
  { href: "/operator/profile", label: "Profile", icon: UserCircle, roles: ["operator"] },
  { href: "/admin", label: "Overview", icon: LayoutDashboard, roles: ["admin"] },
  { href: "/admin/users", label: "Users", icon: Users, roles: ["admin"] },
  { href: "/admin/branches", label: "Branches", icon: Building2, roles: ["admin"] },
  { href: "/admin/parcels", label: "Parcels", icon: Package, roles: ["admin"] },
  { href: "/admin/reports", label: "Reports", icon: LayoutDashboard, roles: ["admin"] },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: ShieldCheck, roles: ["admin"] },
  { href: "/admin/profile", label: "Profile", icon: UserCircle, roles: ["admin"] },
];

function NavLinks({
  items,
  pathname,
  homeHref,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  homeHref: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex flex-1 flex-col gap-1" aria-label="Dashboard navigation">
      {items.map((item) => {
        const active =
          pathname === item.href ||
          (item.href !== homeHref && pathname.startsWith(item.href + "/"));
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function DashboardShell({ children, title, description, actions }: { children: ReactNode; title: string; description?: string; actions?: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));
  const homeHref = getDefaultRoute(user.role);


  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:flex lg:flex-col">
          <div className="flex h-16 items-center gap-2 border-b border-border px-5">
            <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
            <Link href={getDefaultRoute(user.role)} className="text-lg font-semibold text-foreground">ParcelPro</Link>
          </div>
          <div className="flex flex-1 flex-col gap-4 p-4">
            <div className="rounded-lg bg-muted/50 px-3 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Signed in as</p>
              <p className="mt-1 truncate text-sm font-medium text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground capitalize">{user.role}</p>
              {user.role === "operator" && (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  {user.branchId ? <span className="break-all">Branch ID: {user.branchId}</span> : "No branch assigned"}
                </p>
              )}
            </div>
            <NavLinks items={items} pathname={pathname} homeHref={homeHref} />
            <Button variant="outline" className="w-full justify-start gap-2" onClick={() => void logout()}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </Button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-6">
            <div className="flex items-center gap-3">
              <button className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </button>
              <Link href={getDefaultRoute(user.role)} className="flex items-center gap-2 font-semibold text-foreground lg:hidden">
                <Truck className="h-5 w-5 text-primary" aria-hidden="true" /> ParcelPro
              </Link>
              <span className="hidden text-sm text-muted-foreground lg:inline">Courier Management</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
              <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => void logout()} aria-label="Sign out">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>

          {mobileOpen && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} aria-hidden="true" />
              <div className="absolute inset-y-0 left-0 flex w-72 max-w-full flex-col border-r border-border bg-card p-4 shadow-xl">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-lg font-semibold">ParcelPro</span>
                  <button className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="mb-4 rounded-lg bg-muted/50 px-3 py-3 text-sm">
                  <p className="font-medium text-foreground">{user.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{user.role}</p>
                </div>
                <NavLinks items={items} pathname={pathname} homeHref={homeHref} onNavigate={() => setMobileOpen(false)} />
                <Button variant="outline" className="mt-4 w-full justify-start gap-2" onClick={() => void logout()}>
                  <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                </Button>
              </div>
            </div>
          )}

          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl space-y-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
                  {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
                </div>
                {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
              </div>
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}