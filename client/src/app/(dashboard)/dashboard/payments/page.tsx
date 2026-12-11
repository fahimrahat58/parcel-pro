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
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api-client";
import * as paymentsService from "@/services/payments.service";
import { formatDate, formatMoney, statusLabel } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load payments."; }

function Payments() {
  const [page, setPage] = useState(1);
  const query = useMemo(() => ({ page, limit: 20 }), [page]);
  const q = useQuery({ queryKey: ["my-payments", query], queryFn: () => paymentsService.listPayments(query) });
  const data = q.data;

  return (
    <DashboardShell title="Payments" description="Your SSLCommerz prepaid payment attempts. Final status is confirmed by the server.">
      <Card>
        <CardHeader>
          <CardTitle>Payment history</CardTitle>
          <CardDescription>Includes initiated, pending, paid, failed, and cancelled attempts.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {q.isLoading ? <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
            : q.isError ? <Alert variant="error" title="Could not load payments" message={err(q.error)} />
            : !data?.items.length ? <EmptyState title="No payments yet" description="Prepaid parcel payments you initiate will appear here." action={<Button asChild><Link href="/dashboard/parcels">Go to parcels</Link></Button>} />
            : (
              <Table>
                <THead><TR><TH>Transaction</TH><TH>Status</TH><TH>Amount</TH><TH>Initiated</TH><TH className="text-right">Action</TH></TR></THead>
                <TBody>
                  {data.items.map((p) => (
                    <TR key={p.id}>
                      <TD className="font-medium text-foreground">{p.tranId}</TD>
                      <TD className="text-muted-foreground">{statusLabel(p.status)}</TD>
                      <TD className="text-muted-foreground">{formatMoney(p.amount)} {p.currency}</TD>
                      <TD className="text-muted-foreground">{formatDate(p.initiatedAt)}</TD>
                      <TD className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" asChild><Link href={`/dashboard/payments/result?tranId=${encodeURIComponent(p.tranId)}`}>Status</Link></Button>
                          <Button variant="ghost" size="sm" asChild><Link href={`/dashboard/parcels/${p.parcelId}`}>Parcel</Link></Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          {data && <div className="flex items-center justify-between gap-3 border-t border-border pt-4"><p className="text-sm text-muted-foreground">Page {data.meta.page} of {data.meta.totalPages ?? 1} · {data.meta.total} payments</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={page >= (data.meta.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button></div></div>}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

export default function CustomerPaymentsPage() { return <RoleGuard allow={["customer"]}><Payments /></RoleGuard>; }
