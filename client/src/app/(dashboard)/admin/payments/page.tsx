"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api-client";
import * as paymentsService from "@/services/payments.service";
import { formatDate, formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load payments."; }
const statusVariant = (s: string): "success" | "danger" | "warning" | "muted" =>
  s === "paid" ? "success" : s === "failed" || s === "expired" ? "danger" : s === "cancelled" ? "warning" : "muted";

function AdminPayments() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [tranId, setTranId] = useState("");
  const [lookup, setLookup] = useState("");
  const list = useQuery({ queryKey: ["admin-payments", { page, status }], queryFn: () => paymentsService.listPayments({ page, limit: 20, status: status || undefined }) });
  const byTran = useQuery({ queryKey: ["admin-payment-tran", lookup], queryFn: () => paymentsService.getPaymentByTranId(lookup), enabled: !!lookup });
  const items = list.data?.items ?? [];

  return (
    <DashboardShell title="Payments" description="Admin visibility into prepaid payment attempts. Gateway secrets and raw sensitive payloads are not shown.">
      <Card>
        <CardHeader><CardTitle>Find by transaction ID</CardTitle><CardDescription>Lookup uses server-side payment records.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); setLookup(tranId.trim()); }}>
            <div className="flex-1 space-y-2"><Label htmlFor="tran">Transaction ID</Label><Input id="tran" value={tranId} onChange={(e) => setTranId(e.target.value)} placeholder="PPPAY..." /></div>
            <div className="sm:self-end"><Button type="submit" variant="outline">Lookup</Button></div>
          </form>
          {byTran.isError && <Alert variant="error" title="Lookup failed" message={err(byTran.error)} />}
          {byTran.data && (
            <div className="rounded-lg border border-border p-3 text-sm grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div><p className="text-muted-foreground">Transaction</p><p className="font-medium">{byTran.data.tranId}</p></div>
              <div><p className="text-muted-foreground">Parcel</p><p className="font-medium font-mono text-xs">{byTran.data.parcelId}</p></div>
              <div><p className="text-muted-foreground">Amount</p><p className="font-medium">{formatMoney(byTran.data.amount)} {byTran.data.currency}</p></div>
              <div><p className="text-muted-foreground">Status</p><Badge variant={statusVariant(byTran.data.status)}>{byTran.data.statusLabel}</Badge></div>
              <div><p className="text-muted-foreground">Gateway status</p><p className="font-medium">{byTran.data.gatewayStatus ?? "?"}</p></div>
              <div><p className="text-muted-foreground">Validation</p><p className="font-medium">{byTran.data.validationStatus ?? "?"}</p></div>
              <div><p className="text-muted-foreground">Initiated</p><p className="font-medium">{formatDate(byTran.data.initiatedAt)}</p></div>
              <div><p className="text-muted-foreground">Paid/Updated</p><p className="font-medium">{formatDate(byTran.data.paidAt ?? byTran.data.updatedAt)}</p></div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Payment attempts</CardTitle><CardDescription>Prepaid parcel payments (all customers).</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-xs space-y-2"><Label htmlFor="status">Status</Label><Select id="status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="initiated">Initiated</option><option value="pending">Pending</option><option value="validating">Validating</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></Select></div>
          {list.isError && <Alert variant="error" title="Unable to load payments" message={err(list.error)} />}
          {list.isLoading ? <div className="space-y-2">{Array.from({length:6}).map((_,i)=><Skeleton key={i} className="h-10 w-full" />)}</div>
            : items.length === 0 ? <p className="text-sm text-muted-foreground">No payment records found.</p>
            : <Table><THead><TR><TH>Tran ID</TH><TH>Parcel</TH><TH>Method</TH><TH>Amount</TH><TH>Status</TH><TH>Gateway/Validation</TH><TH>Initiated</TH><TH>Paid</TH></TR></THead><TBody>{items.map((p) => (
              <TR key={p.id}>
                <TD className="font-medium text-xs">{p.tranId}</TD>
                <TD className="font-mono text-xs">{p.parcelId}</TD>
                <TD>{p.provider} / {p.purpose}</TD>
                <TD>{formatMoney(p.amount)} {p.currency}</TD>
                <TD><Badge variant={statusVariant(p.status)}>{p.status}</Badge></TD>
                <TD className="text-xs text-muted-foreground">{p.gatewayStatus ?? "?"} / {p.validationStatus ?? "?"}</TD>
                <TD>{formatDate(p.initiatedAt)}</TD>
                <TD>{formatDate(p.paidAt)}</TD>
              </TR>
            ))}</TBody></Table>}
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Page {list.data?.meta.page ?? page} of {list.data?.meta.totalPages ?? 1} ({list.data?.meta.total ?? 0} total)</p>
            <div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || list.isFetching} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button><Button variant="outline" size="sm" disabled={page >= (list.data?.meta.totalPages ?? 1) || list.isFetching} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
          </div>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

export default function AdminPaymentsPage() { return <RoleGuard allow={["admin"]}><AdminPayments /></RoleGuard>; }
