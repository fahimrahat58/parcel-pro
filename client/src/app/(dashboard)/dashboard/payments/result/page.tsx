"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/api-client";
import * as paymentsService from "@/services/payments.service";
import { formatDate, formatMoney, statusLabel } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Could not load payment status."; }

function Result() {
  const sp = useSearchParams();
  const tranIdParam = (sp.get("tranId") ?? "").trim();
  const parcelId = (sp.get("parcelId") ?? "").trim();
  const redirectResult = (sp.get("result") ?? "").trim().toLowerCase();
  const [polling, setPolling] = useState(true);

  const lookup = useQuery({
    queryKey: ["payment-lookup-by-parcel", parcelId],
    queryFn: async () => {
      const res = await paymentsService.listPayments({ parcelId, page: 1, limit: 1 });
      return res.items[0]?.tranId ?? null;
    },
    enabled: !tranIdParam && !!parcelId,
  });

  const tranId = tranIdParam || lookup.data || "";

  const query = useQuery({
    queryKey: ["payment-by-tran", tranId],
    queryFn: () => paymentsService.getPaymentByTranId(tranId),
    enabled: !!tranId,
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (!polling) return false;
      if (!status) return 3000;
      return ["initiated", "pending", "validating"].includes(status) ? 3000 : false;
    },
  });

  const status = query.data?.status;
  const isPending = !status || ["initiated", "pending", "validating"].includes(status);
  const tone = useMemo(() => {
    const status = query.data?.status;
    if (status === "paid") return { variant: "success" as const, title: "Payment verified", message: "The server confirmed your SSLCommerz payment." };
    if (status === "failed") return { variant: "error" as const, title: "Payment failed", message: "The payment was not completed. You can retry from the parcel page if the parcel is still eligible." };
    if (status === "cancelled") return { variant: "warning" as const, title: "Payment cancelled", message: "The payment was cancelled. No parcel payment was marked as paid." };
    if (status === "pending" || status === "initiated" || status === "validating") return { variant: "info" as const, title: "Payment pending verification", message: "We are waiting for server-side gateway validation. This page checks automatically." };
    if (redirectResult === "success") return { variant: "warning" as const, title: "Returned from gateway", message: "Gateway redirect received, but payment is confirmed only after server verification." };
    if (redirectResult === "fail" || redirectResult === "cancel") return { variant: "warning" as const, title: "Payment not completed", message: "The gateway reported the payment was not completed. Check the server-verified status below." };
    return null;
  }, [query.data?.status, redirectResult]);

  return (
    <DashboardShell title="Payment result" description="Final payment status is confirmed by the server, not by the browser redirect.">
      {!tranId && !lookup.isLoading ? <Alert variant="error" title="Missing payment reference" message="No payment reference was found. Open the parcel and start or check a payment." /> : null}
      {tone && <Alert variant={tone.variant === "warning" ? "info" : tone.variant} title={tone.title} message={tone.message} />}

      <Card>
        <CardHeader>
          <CardTitle>SSLCommerz payment status</CardTitle>
          <CardDescription>Transaction reference: {tranId || "?"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(!tranId && lookup.isLoading) || (tranId && query.isLoading) ? <Skeleton className="h-24 w-full" /> : query.isError ? <Alert variant="error" title="Unable to load payment" message={err(query.error)} /> : query.data ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Status</span><span className="font-medium text-foreground">{statusLabel(query.data.status)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Amount</span><span className="text-foreground">{formatMoney(query.data.amount)} {query.data.currency}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Parcel</span><Link className="text-primary underline-offset-4 hover:underline" href={`/dashboard/parcels/${query.data.parcelId}`}>Open parcel</Link></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Initiated</span><span className="text-foreground">{formatDate(query.data.initiatedAt)}</span></div>
              {query.data.paidAt && <div className="flex justify-between gap-4"><span className="text-muted-foreground">Paid at</span><span className="text-foreground">{formatDate(query.data.paidAt)}</span></div>}
              {query.data.gatewayTransactionId && <div className="flex justify-between gap-4"><span className="text-muted-foreground">Gateway reference</span><span className="text-foreground">{query.data.gatewayTransactionId}</span></div>}
              {["initiated", "pending", "validating"].includes(query.data.status) && <p className="text-xs text-muted-foreground">Waiting for server verification. If this stays pending, refresh status; do not assume the payment succeeded from the redirect.</p>}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setPolling(true); void lookup.refetch(); void query.refetch(); }} disabled={(!tranId && !parcelId) || query.isFetching || lookup.isFetching}>{(query.isFetching || lookup.isFetching) && isPending ? "Refreshing..." : "Refresh status"}</Button>
            {query.data?.parcelId && <Button asChild><Link href={`/dashboard/parcels/${query.data.parcelId}`}>Back to parcel</Link></Button>}
            <Button variant="ghost" asChild><Link href="/dashboard/parcels">My parcels</Link></Button>
          </div>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

export default function PaymentResultPage() {
  return <RoleGuard allow={["customer"]}><Result /></RoleGuard>;
}
