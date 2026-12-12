"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, Search } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { PublicHeader } from "@/components/layout/public-header";
import { ApiClientError } from "@/lib/api-client";
import * as publicService from "@/services/public.service";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load branch coverage."; }

export default function PublicBranchesPage() {
  const [search, setSearch] = useState("");
  const [district, setDistrict] = useState("");
  const [submitted, setSubmitted] = useState({ search: "", district: "" });
  const query = useQuery({ queryKey: ["public-branches", submitted], queryFn: () => publicService.listPublicBranches({ search: submitted.search || undefined, district: submitted.district || undefined, limit: 100 }) });
  const branches = useMemo(() => query.data ?? [], [query.data]);
  const districts = useMemo(() => Array.from(new Set(branches.map((b) => b.district).filter(Boolean) as string[])).sort(), [branches]);

  return (
    <main className="min-h-screen bg-background">
      <PublicHeader />
      <div className="mx-auto w-full max-w-6xl px-6 py-12 sm:px-8">
        <div className="mb-8 max-w-2xl space-y-2">
          <p className="text-sm font-medium text-primary">Service coverage</p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Active branches</h1>
          <p className="text-muted-foreground">Find active Bangla Express / ParcelPro branch coverage by branch name, code, area, or district.</p>
        </div>

        <Card className="mb-6">
          <CardHeader><CardTitle>Search branches</CardTitle><CardDescription>Only active public branch information is shown.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end" onSubmit={(e) => { e.preventDefault(); setSubmitted({ search: search.trim(), district: district.trim() }); }}>
              <div className="space-y-2"><Label htmlFor="search">Name / code / area</Label><Input id="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. Dhanmondi or DHA-01" /></div>
              <div className="space-y-2"><Label htmlFor="district">District</Label><Input id="district" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Dhaka" list="districts" /><datalist id="districts">{districts.map((d) => <option key={d} value={d} />)}</datalist></div>
              <Button type="submit"><Search className="h-4 w-4" aria-hidden="true" />Search</Button>
            </form>
          </CardContent>
        </Card>

        {query.isError && <Alert variant="error" title="Unable to load branches" message={err(query.error)} className="mb-4" />}

        {query.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36 w-full" />)}</div>
        ) : branches.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No active branches matched your search.</CardContent></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {branches.map((b) => (
              <Card key={b.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="rounded-lg bg-primary/10 p-2 text-primary"><Building2 className="h-5 w-5" aria-hidden="true" /></div>
                      <div><CardTitle className="text-base">{b.name}</CardTitle><CardDescription>Code: {b.code}</CardDescription></div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex items-start gap-2 text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{[b.area, b.district].filter(Boolean).join(", ") || "Coverage area available on request"}</span></div>
                  {b.address && <p className="text-muted-foreground">{b.address}</p>}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
