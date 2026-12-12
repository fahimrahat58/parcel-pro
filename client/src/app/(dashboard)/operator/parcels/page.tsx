"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams, useRouter } from "next/navigation";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import * as parcelsService from "@/services/parcels.service";
import { StatusBadge, formatDate, formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load parcels."; }

const VIEWS = [
  { value: "", label: "Current branch (default)" },
  { value: "at_branch", label: "At branch now" },
  { value: "incoming", label: "Incoming" },
  { value: "booked_here", label: "Booked here" },
  { value: "destined_here", label: "Destined here" },
] as const;

function OperatorParcels() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const view = params.get("view") ?? "";

  const query = useMemo(() => ({ page, limit: 20, search: search.trim() || undefined, status: status || undefined, view: view || undefined }), [page, search, status, view]);
  const parcels = useQuery({ queryKey: ["operator-parcels", query], queryFn: () => parcelsService.listParcels(query), enabled: !!user?.branchId });
  const items = parcels.data?.items ?? [];

  const onViewChange = (next: string) => {
    setPage(1);
    const sp = new URLSearchParams(Array.from(params.entries()));
    if (next) sp.set("view", next); else sp.delete("view");
    router.replace(`/operator/parcels${sp.toString() ? `?${sp.toString()}` : ""}`);
  };

  return (
    <DashboardShell title="Parcels" description="Server-enforced branch-scope views. Use a view to focus on the next operational action.">
      {!user?.branchId && <Alert variant="info" title="No branch assignment" message="Your account cannot manage parcels until an admin assigns an active branch." />}
      <Card>
        <CardHeader><CardTitle>Branch parcel views</CardTitle><CardDescription>Views are enforced by the server for your assigned branch.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-2"><Label htmlFor="view">View</Label><Select id="view" value={view} onChange={(e) => onViewChange(e.target.value)}><>{VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</></Select></div>
            <div className="space-y-2 md:col-span-2"><Label htmlFor="search">Search</Label><Input id="search" placeholder="Tracking ID or receiver" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
            <div className="space-y-2"><Label htmlFor="status">Status</Label><Select id="status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="booked">Booked</option><option value="received_at_origin">Received at origin</option><option value="in_transit">In transit</option><option value="received_at_destination">Received at destination</option><option value="out_for_delivery">Out for delivery</option><option value="delivered">Delivered</option><option value="delivery_failed">Delivery failed</option><option value="cancelled">Cancelled</option></Select></div>
          </div>

          {parcels.isError && <Alert variant="error" title="Unable to load parcels" message={err(parcels.error)} />}
          {parcels.isLoading ? <div className="space-y-2">{Array.from({length:6}).map((_,i)=><Skeleton key={i} className="h-10 w-full" />)}</div>
            : items.length === 0 ? <EmptyState title="No parcels found" description="No parcels match this branch view/filter." />
            : <Table><THead><TR><TH>Tracking</TH><TH>Status</TH><TH>Receiver</TH><TH>Origin</TH><TH>Destination</TH><TH>Current</TH><TH>Collectable</TH><TH>Created</TH><TH className="text-right">Action</TH></TR></THead><TBody>{items.map((p) => (
              <TR key={p.id}>
                <TD className="font-medium">{p.trackingId}</TD>
                <TD><StatusBadge status={p.status} /></TD>
                <TD>{p.receiver.name}</TD>
                <TD>{p.originBranch?.name ?? "?"}</TD>
                <TD>{p.destinationBranch?.name ?? "?"}</TD>
                <TD>{p.currentBranch?.name ?? "?"}</TD>
                <TD>{p.paymentType === "cod" ? formatMoney(p.totalCollectableAmount) : formatMoney(p.deliveryCharge)}</TD>
                <TD>{formatDate(p.createdAt)}</TD>
                <TD className="text-right"><Button asChild size="sm" variant="outline"><Link href={`/operator/parcels/${p.id}`}>Handle</Link></Button></TD>
              </TR>
            ))}</TBody></Table>}

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Page {parcels.data?.meta.page ?? page} of {parcels.data?.meta.totalPages ?? 1} ({parcels.data?.meta.total ?? 0} total)</p>
            <div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || parcels.isFetching} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button><Button variant="outline" size="sm" disabled={page >= (parcels.data?.meta.totalPages ?? 1) || parcels.isFetching} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
          </div>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

export default function OperatorParcelsPage() { return <RoleGuard allow={["operator"]}><OperatorParcels /></RoleGuard>; }
