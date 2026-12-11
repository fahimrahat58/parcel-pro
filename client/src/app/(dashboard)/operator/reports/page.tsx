"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api-client";
import * as reports from "@/services/reports.service";
import { formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load report."; }
function Stat({ label, value, loading }: { label: string; value: string | number | undefined; loading: boolean }) {
  return <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle></CardHeader><CardContent>{loading ? <Skeleton className="h-8 w-20" /> : <p className="text-2xl font-semibold text-foreground">{value ?? "?"}</p>}</CardContent></Card>;
}

function Reports() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [applied, setApplied] = useState<{from?:string;to?:string}>({});
  const q = applied;
  const summary = useQuery({ queryKey: ["report-summary-operator", q], queryFn: () => reports.getSummary(q) });
  const parcels = useQuery({ queryKey: ["report-parcels-operator", q], queryFn: () => reports.getParcelReport(q) });
  const cod = useQuery({ queryKey: ["report-cod-operator", q], queryFn: () => reports.getCodReport(q) });

  return (
    <DashboardShell title="Branch Reports" description="Branch-scoped operational metrics from live data.">
      <Card>
        <CardHeader><CardTitle>Date range</CardTitle><CardDescription>Filter branch reports by creation date.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-2"><Label htmlFor="from">From</Label><Input id="from" type="date" value={from} onChange={(e)=>setFrom(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="to">To</Label><Input id="to" type="date" value={to} onChange={(e)=>setTo(e.target.value)} /></div>
          <div className="flex gap-2"><Button onClick={() => setApplied({ ...(from?{from}:{ }), ...(to?{to}:{ }) })}>Apply</Button><Button variant="outline" onClick={() => { setFrom(""); setTo(""); setApplied({}); }}>Reset</Button></div>
        </CardContent>
      </Card>

      {summary.isError && <Alert variant="error" title="Summary unavailable" message={err(summary.error)} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total parcels" value={summary.data?.parcels.total} loading={summary.isLoading} />
        <Stat label="Delivered" value={summary.data?.parcels.delivered} loading={summary.isLoading} />
        <Stat label="In transit / active" value={summary.data?.parcels.inTransit} loading={summary.isLoading} />
        <Stat label="Cancelled" value={summary.data?.parcels.cancelled} loading={summary.isLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Parcels by status</CardTitle><CardDescription>Branch-scoped parcel counts.</CardDescription></CardHeader>
          <CardContent>
            {parcels.isLoading ? <Skeleton className="h-32 w-full" /> : parcels.isError ? <Alert variant="error" title="Parcel report unavailable" message={err(parcels.error)} /> :
              !parcels.data?.items.length ? <p className="text-sm text-muted-foreground">No parcel data for this range.</p> :
              <Table><THead><TR><TH>Status</TH><TH>Payment type</TH><TH className="text-right">Count</TH></TR></THead><TBody>{parcels.data.items.map((r,i)=>(<TR key={i}><TD className="font-medium text-foreground">{r.status}</TD><TD className="text-muted-foreground">{r.paymentType}</TD><TD className="text-right">{r.count}</TD></TR>))}</TBody></Table>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>COD summary</CardTitle><CardDescription>Branch COD collected/pending amounts.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {cod.isLoading ? <Skeleton className="h-32 w-full" /> : cod.isError ? <Alert variant="error" title="COD report unavailable" message={err(cod.error)} /> : (<>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><p className="text-muted-foreground">Amount collected</p><p className="font-semibold text-foreground">{formatMoney(cod.data?.totals.amountCollected ?? 0)}</p></div>
                <div><p className="text-muted-foreground">Pending amount</p><p className="font-semibold text-foreground">{formatMoney(cod.data?.totals.pendingAmount ?? 0)}</p></div>
              </div>
              {cod.data?.items.length ? <Table><THead><TR><TH>Status</TH><TH className="text-right">Count</TH><TH className="text-right">Collected</TH></TR></THead><TBody>{cod.data.items.map((r)=>(<TR key={r.status}><TD className="font-medium text-foreground">{r.status}</TD><TD className="text-right">{r.count}</TD><TD className="text-right">{formatMoney(r.amountCollected)}</TD></TR>))}</TBody></Table> : <p className="text-sm text-muted-foreground">No COD records for this range.</p>}
            </>)}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function OperatorReportsPage() { return <RoleGuard allow={["operator"]}><Reports /></RoleGuard>; }
