"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Modal } from "@/components/ui/modal";
import { ApiClientError } from "@/lib/api-client";
import * as parcelsService from "@/services/parcels.service";
import * as paymentsService from "@/services/payments.service";
import { ParcelSummaryCards, ParcelTimeline, formatDate, formatMoney, statusLabel } from "@/components/parcels/parcel-ui";

function err(e: unknown, fallback: string) { return e instanceof ApiClientError ? e.message : fallback; }

function Detail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const qc = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const detailQuery = useQuery({ queryKey: ["parcel", id], queryFn: () => parcelsService.getParcel(id) });
  const eventsQuery = useQuery({ queryKey: ["parcel-events", id], queryFn: () => parcelsService.getParcelEvents(id) });
  const parcel = detailQuery.data?.parcel;
  const cod = detailQuery.data?.codRecord;

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["parcel", id] }),
      qc.invalidateQueries({ queryKey: ["parcel-events", id] }),
      qc.invalidateQueries({ queryKey: ["my-parcels"] }),
      qc.invalidateQueries({ queryKey: ["payments"] }),
    ]);
  };

  const cancelMutation = useMutation({
    mutationFn: () => parcelsService.cancelParcel(id, { reason: cancelReason.trim() }),
    onSuccess: async () => { setCancelOpen(false); setCancelReason(""); setActionError(null); setActionSuccess("Parcel cancelled."); await invalidate(); },
    onError: (e) => setActionError(err(e, "Could not cancel parcel.")),
  });
  const payMutation = useMutation({
    mutationFn: async () => {
      const idempotencyKey = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;
      return paymentsService.initiateSslCommerzPayment({ parcelId: id, ...(idempotencyKey ? { idempotencyKey } : {}) });
    },
    onSuccess: (data) => {
      if (data.gatewayUrl) {
        window.location.assign(data.gatewayUrl);
        return;
      }
      setActionError(null);
      setActionSuccess("Payment attempt created. Check payment status from the result page.");
    },
    onError: (e) => setActionError(err(e, "Could not start online payment.")),
  });

  if (detailQuery.isLoading) return <DashboardShell title="Parcel details" description="Loading parcel..."><div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div></DashboardShell>;
  if (detailQuery.isError || !parcel) return <DashboardShell title="Parcel details" description="Parcel could not be loaded." actions={<Button variant="outline" asChild><Link href="/dashboard/parcels">Back</Link></Button>}><Alert variant="error" title="Unable to load parcel" message={err(detailQuery.error, "Parcel not found or not accessible.")} /></DashboardShell>;

  const actions = parcel.allowedActions;
  const canCancel = !!actions?.canCancel;
  const canPayOnline = !!actions?.canInitiatePayment;

  return (
    <DashboardShell title={`Parcel ${parcel.trackingId}`} description="Server-authoritative parcel details and timeline." actions={<Button variant="outline" asChild><Link href="/dashboard/parcels">Back to list</Link></Button>}>
      {actionError && <Alert variant="error" title="Action failed" message={actionError} />}
      {actionSuccess && <Alert variant="success" message={actionSuccess} />}
      <ParcelSummaryCards parcel={parcel} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card><CardHeader><CardTitle>Timeline</CardTitle><CardDescription>Append-only parcel events.</CardDescription></CardHeader><CardContent>{eventsQuery.isLoading ? <Skeleton className="h-32 w-full" /> : eventsQuery.isError ? <Alert variant="error" message={err(eventsQuery.error, "Unable to load timeline.")} /> : <ParcelTimeline events={eventsQuery.data ?? []} />}</CardContent></Card>

        <div className="space-y-6">
          <Card><CardHeader><CardTitle>Details</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Sender</span><span className="text-right text-foreground">{parcel.sender.name} ? {parcel.sender.phone}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Sender address</span><span className="text-right text-foreground">{parcel.sender.address}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Receiver</span><span className="text-right text-foreground">{parcel.receiver.name} ? {parcel.receiver.phone}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Receiver address</span><span className="text-right text-foreground">{parcel.receiver.address}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Payment type</span><span className="text-right text-foreground">{statusLabel(parcel.paymentType)}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Delivery charge</span><span className="text-right text-foreground">{formatMoney(parcel.deliveryCharge)}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">COD amount</span><span className="text-right text-foreground">{formatMoney(parcel.codAmount)}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Total collectable</span><span className="text-right text-foreground">{formatMoney(parcel.totalCollectableAmount)}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Created</span><span className="text-right text-foreground">{formatDate(parcel.createdAt)}</span></div>
            {parcel.cancelReason && <div className="flex justify-between gap-4"><span className="text-muted-foreground">Cancellation reason</span><span className="text-right text-foreground">{parcel.cancelReason}</span></div>}
            {cod && <div className="rounded-md border border-border p-3"><p className="font-medium text-foreground">COD record</p><p className="mt-1 text-muted-foreground">Due {formatMoney(cod.amountDue)} ? Collected {formatMoney(cod.amountCollected)} ? {statusLabel(cod.status)}</p>{cod.collectedAt && <p className="mt-1 text-muted-foreground">Collected at {formatDate(cod.collectedAt)}</p>}</div>}
          </CardContent></Card>

          {canPayOnline && <Card><CardHeader><CardTitle>Online payment</CardTitle><CardDescription>Pay the server-calculated delivery charge securely via SSLCommerz hosted checkout.</CardDescription></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Payable amount: <span className="font-medium text-foreground">{formatMoney(parcel.deliveryCharge)}</span> (BDT). You will be redirected to SSLCommerz.</p><div className="flex gap-2"><Button onClick={() => { setActionError(null); setActionSuccess(null); payMutation.mutate(); }} disabled={payMutation.isPending}>{payMutation.isPending ? "Redirecting..." : "Pay online"}</Button><Button variant="outline" asChild><Link href={`/dashboard/payments/result?parcelId=${encodeURIComponent(parcel.id)}`}>Payment status</Link></Button></div><p className="text-xs text-muted-foreground">Do not refresh repeatedly during redirect. Final payment status is confirmed by the server.</p></CardContent></Card>}
          {canCancel && <Card><CardHeader><CardTitle>Cancel parcel</CardTitle><CardDescription>Available only before the allowed workflow boundary. Cancellation is final.</CardDescription></CardHeader><CardContent><Button variant="outline" onClick={() => { setActionError(null); setActionSuccess(null); setCancelOpen(true); }}>Cancel parcel</Button></CardContent></Card>}
        </div>
      </div>

      <Modal open={cancelOpen} title="Cancel parcel" description="This action cannot be undone. Provide a reason for the cancellation." onClose={() => setCancelOpen(false)} footer={<><Button variant="outline" onClick={() => setCancelOpen(false)}>Keep parcel</Button><Button variant="default" className="bg-red-600 hover:bg-red-700" disabled={cancelReason.trim().length < 3 || cancelMutation.isPending} onClick={() => cancelMutation.mutate()}>{cancelMutation.isPending ? "Cancelling..." : "Confirm cancellation"}</Button></>}>
        <div className="space-y-2"><Label htmlFor="cancel-reason">Reason</Label><Input id="cancel-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Reason for cancellation" /><FieldError message={cancelReason && cancelReason.trim().length < 3 ? "Reason must be at least 3 characters" : undefined} /></div>
      </Modal>
    </DashboardShell>
  );
}

export default function ParcelDetailPage() { return <RoleGuard allow={["customer"]}><Detail /></RoleGuard>; }
