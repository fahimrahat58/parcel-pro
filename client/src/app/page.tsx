import Link from "next/link";
import type { SVGProps } from "react";
import { Package, ShieldCheck, Truck, ArrowRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/layout/public-header";

const highlights = [
  { title: "Branch-Aware Accounts", description: "Operators are bound to an active branch, and that scope is enforced by the API on every request.", icon: BuildingIcon },
  { title: "Secure by Design", description: "Session-based authentication, protected APIs, and strict role/branch authorization.", icon: ShieldCheck },
  { title: "Operational Foundations", description: "Customer, operator, and admin dashboards are in place and ready for parcel workflows as their APIs land.", icon: Package },
];

function BuildingIcon(props: SVGProps<SVGSVGElement>) { return <MapPin {...props} />; }

export default function Home() {
  return (
    <main className="min-h-screen bg-background">
      <PublicHeader />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-14 px-6 py-16 sm:px-8 lg:py-24">
        <section className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="max-w-2xl space-y-6">
            <p className="inline-flex w-fit rounded-full border border-border bg-card px-3 py-1 text-sm font-medium text-muted-foreground">
              Bangla Express Courier Ltd.
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              Courier operations, organized in one place.
            </h1>
            <p className="max-w-xl text-lg leading-8 text-muted-foreground">
              ParcelPro helps customers, branch operators, and administrators manage courier operations with secure role-based access. Book parcels, track deliveries, collect COD, and confirm prepaid payments through server-verified workflows.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/register">Create customer account <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/track">Track parcel</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Staff member? <Link href="/staff-login" className="font-medium text-primary hover:underline">Sign in to staff portal</Link>
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-3 text-primary"><Truck className="h-6 w-6" aria-hidden="true" /></div>
              <div>
                <p className="font-semibold text-foreground">ParcelPro Platform</p>
                <p className="text-sm text-muted-foreground">Built for reliable courier delivery</p>
              </div>
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-4">
              {[
                ["Customers", "Book, track, pay, cancel"],
                ["Operators", "Branch-scoped parcel handling"],
                ["Admins", "Users, branches, reports, audit"],
                ["Security", "Role & branch isolation"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-muted/50 p-4">
                  <dt className="text-sm font-medium text-foreground">{k}</dt>
                  <dd className="mt-1 text-xs text-muted-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3" aria-label="Platform highlights">
          {highlights.map(({ title, description, icon: Icon }) => (
            <article key={title} className="rounded-xl border border-border bg-card p-6 shadow-sm">
              <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold text-card-foreground">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
            </article>
          ))}
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-card-foreground">Integrated workflows</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Customer booking and tracking, operator branch operations, admin management/reporting, and SSLCommerz prepaid initiation are integrated with backend-authoritative validation. External sandbox/deployment verification remains separately tracked where credentials or infrastructure are unavailable.
          </p>
        </section>
      </div>
    </main>
  );
}