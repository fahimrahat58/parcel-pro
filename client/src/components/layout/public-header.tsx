import Link from "next/link";
import { Truck } from "lucide-react";

export function PublicHeader() {
  return (
    <header className="border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6 sm:px-8">
        <Link href="/" className="flex items-center gap-2 font-semibold text-foreground">
          <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
          <span>ParcelPro</span>
        </Link>
        <nav className="flex flex-wrap items-center gap-4 text-sm" aria-label="Public navigation">
          <Link href="/track" className="text-muted-foreground hover:text-foreground">Track</Link>
          <Link href="/calculate-charge" className="text-muted-foreground hover:text-foreground">Fee calculator</Link>
          <Link href="/branches" className="text-muted-foreground hover:text-foreground">Branches</Link>
          <Link href="/login" className="text-muted-foreground hover:text-foreground">Sign in</Link>
          <Link href="/register" className="rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground hover:opacity-90">Create account</Link>
        </nav>
      </div>
    </header>
  );
}
