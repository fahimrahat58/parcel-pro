"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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

function OperatorParcels() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const query = useMemo(() => ({ page, limit: 20, ...(search ? { search } : {}), ...(status ? { status } : {}), sortBy: "createdAt", sortOrder: "desc" as const }), [page, search, status]);
  const q = useQuery({ queryKey: ["operator-parcels", query, user?.branchId], queryFn: () => parcelsService.listParcels(query), enabled: !!user?.branchId });
  const data = q.data;

  return (
    <DashboardShell title="Branch parcels" description="Parcels scoped to your assigned branch.">
      {!user?.branchId ? <Alert variant="error" title="Branch assignment required" message="Your operator account has no active branch assignment. Contact an administrator." /> : (
      <Card>
        <CardHeader><CardTitle>Branch parcel queue</CardTitle><CardDescription>Only parcels in your current branch scope are returned by the API.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="search">Search</Label><Input id="search" placeholder="Tracking ID, receiver name/phone" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
            <div className="space-y-2"><Label htmlFor="status">Status</Label><Select id="status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="booked">Booked</option><option value="received_at_origin">Received at origin</option><option value="in_transit">In transit</option><option value="received_at_destination">Received at destination</option><option value="out_for_delivery">Out for delivery</option><option value="delivered">Delivered</option><option value="delivery_failed">Delivery failed</option><option value="cancelled">Cancelled</option></Select></div>
            <div className="flex items-end"><Button variant="outline" onClick={() => { setSearch(""); setStatus(""); setPage(1); }}>Reset</Button></div>
          </div>
          {q.isLoading ? <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
            : q.isError ? <Alert variant="error" title="Could not load parcels" message={err(q.error)} />
            : !data?.items.length ? <EmptyState title="No branch parcels found" description="Parcels assigned to your branch will appear here." />
            : (
              <Table>
                <THead><TR><TH>Tracking</TH><TH>Receiver</TH><TH>Status</TH><TH>Payment</TH><TH>Charge</TH><TH>Created</TH><TH className="text-right">Action</TH></TR></THead>
                <TBody>{data.items.map((p) => (
                  <TR key={p.id}><TD className="font-medium text-foreground">{p.trackingId}</TD><TD className="text-muted-foreground">{p.receiver.name}<div className="text-xs">{p.receiver.phone}</div></TD><TD><StatusBadge status={p.status} /></TD><TD className="text-muted-foreground">{p.paymentType === "cod" ? `COD ${formatMoney(p.totalCollectableAmount)}` : "Prepaid"}</TD><TD className="text-muted-foreground">{formatMoney(p.deliveryCharge)}</TD><TD className="text-muted-foreground">{formatDate(p.createdAt)}</TD><TD className="text-right"><Button variant="outline" size="sm" asChild><Link href={`/operator/parcels/${p.id}`}>Manage</Link></Button></TD></TR>
                ))}</TBody>
              </Table>
            )}
          {data && <div className="flex items-center justify-between gap-3 border-t border-border pt-4"><p className="text-sm text-muted-foreground">Page {data.meta.page} of {data.meta.totalPages ?? data.meta.pages ?? 1} ? {data.meta.total} parcels</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={page >= (data.meta.totalPages ?? data.meta.pages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button></div></div>}
        </CardContent>
      </Card>)}
    </DashboardShell>
  );
}

export default function OperatorParcelsPage() { return <RoleGuard allow={["operator"]}><OperatorParcels /></RoleGuard>; }
