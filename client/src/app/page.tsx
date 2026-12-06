import { Package, ShieldCheck, Truck } from "lucide-react";

const highlights = [
  {
    title: "Branch Operations",
    description:
      "A modular foundation for branch-aware parcel handling across Bangladesh.",
    icon: Truck,
  },
  {
    title: "Secure by Design",
    description:
      "Separate client and server apps with API-first, environment-based configuration.",
    icon: ShieldCheck,
  },
  {
    title: "Parcel Visibility",
    description:
      "Built to support tracking, COD workflows, and prepaid payment operations.",
    icon: Package,
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-16 sm:px-8 lg:py-24">
        <header className="max-w-3xl space-y-5">
          <p className="inline-flex w-fit rounded-full border border-border bg-card px-3 py-1 text-sm font-medium text-muted-foreground">
            Bangla Express Courier Ltd.
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            ParcelPro
          </h1>
          <p className="max-w-2xl text-lg leading-8 text-muted-foreground">
            Courier management foundation for customer bookings, branch operations, parcel
            tracking, COD collection, and prepaid payments.
          </p>
        </header>

        <section className="grid gap-4 md:grid-cols-3" aria-label="Platform highlights">
          {highlights.map(({ title, description, icon: Icon }) => (
            <article
              key={title}
              className="rounded-xl border border-border bg-card p-6 shadow-sm"
            >
              <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold text-card-foreground">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
            </article>
          ))}
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-card-foreground">Phase 1 Status</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Project initialization is in place. Authentication, booking, payments, and
            dashboards will be implemented in later approved phases.
          </p>
        </section>
      </div>
    </main>
  );
}
