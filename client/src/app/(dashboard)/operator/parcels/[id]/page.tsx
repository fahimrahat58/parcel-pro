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
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Modal } from "@/components/ui/modal";
import { ApiClientError } from "@/lib/api-client";
import * as parcelsService from "@/services/parcels.service";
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
  const [nextStatus, setNextStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [amountCollected, setAmountCollected] = useState("");

  const detailQuery = useQuery({ queryKey: ["parcel", id], queryFn: () => parcelsService.getParcel(id) });
  const eventsQuery = useQuery({ queryKey: ["parcel-events", id], queryFn: () => parcelsService.getParcelEvents(id) });
  const parcel = detailQuery.data?.parcel;
  const cod = detailQuery.data?.codRecord;

  const invalidate = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["parcel", id] }), qc.invalidateQueries({ queryKey: ["parcel-events", id] }), qc.invalidateQueries({ queryKey: ["operator-parcels"] })]); };

  const cancelMutation = useMutation({ mutationFn: () => parcelsService.cancelParcel(id, { reason: cancelReason.trim() }), onSuccess: async () => { setCancelOpen(false); setCancelReason(""); setActionError(null); setActionSuccess("Parcel cancelled."); await invalidate(); }, onError: (e) => setActionError(err(e, "Could not cancel parcel.")) });
  const statusMutation = useMutation({ mutationFn: () => parcelsService.transitionParcelStatus(id, { toStatus: nextStatus, ...(statusNote.trim() ? { note: statusNote.trim() } : {}) }), onSuccess: async () => { setNextStatus(""); setStatusNote(""); setActionError(null); setActionSuccess("Parcel status updated."); await invalidate(); }, onError: (e) => setActionError(err(e, "Could not update status.")) });
  const codMutation = useMutation({ mutationFn: () => parcelsService.collectCod(id, { amountCollected: Number(amountCollected) }), onSuccess: async () => { setAmountCollected(""); setActionError(null); setActionSuccess("COD collection recorded."); await invalidate(); }, onError: (e) => setActionError(err(e, "Could not record COD collection.")) });

  if (detailQuery.isLoading) return <DashboardShell title="Parcel details" description="Loading parcel..."><div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div></DashboardShell>;
  if (detailQuery.isError || !parcel) return <DashboardShell title="Parcel details" description="Parcel could not be loaded." actions={<Button variant="outline" asChild><Link href="/operator/parcels">Back</Link></Button>}><Alert variant="error" title="Unable to load parcel" message={err(detailQuery.error, "Parcel not found or not accessible.")} /></DashboardShell>;

  const actions = parcel.allowedActions;
  const canCancel = true && !!actions?.canCancel;
  const canTransition = true && (actions?.allowedNextStatuses?.length ?? 0) > 0;
  const canCollectCod = true && !!actions?.canCollectCod;

  return (
    <DashboardShell title={`Parcel ${parcel.trackingId}`} description="Server-authoritative parcel details and timeline." actions={<Button variant="outline" asChild><Link href="/operator/parcels">Back to list</Link></Button>}>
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

          {canCancel && <Card><CardHeader><CardTitle>Cancel parcel</CardTitle><CardDescription>Available only before the allowed workflow boundary.</CardDescription></CardHeader><CardContent><Button variant="outline" onClick={() => { setActionError(null); setActionSuccess(null); setCancelOpen(true); }}>Cancel parcel</Button></CardContent></Card>}

          {canTransition && <Card><CardHeader><CardTitle>Update status</CardTitle><CardDescription>Only valid next transitions are shown.</CardDescription></CardHeader><CardContent className="space-y-3">
            <div className="space-y-2"><Label htmlFor="next-status">Next status</Label><Select id="next-status" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}><option value="">Select next status</option>{(actions?.allowedNextStatuses ?? []).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select></div>
            <div className="space-y-2"><Label htmlFor="status-note">Note {nextStatus === "delivery_failed" ? "(required for delivery failure)" : "(optional)"}</Label><Input id="status-note" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder={nextStatus === "delivery_failed" ? "Reason for delivery failure" : "Optional note"} /></div>
            <Button disabled={!nextStatus || statusMutation.isPending || (nextStatus === "delivery_failed" && !statusNote.trim())} onClick={() => { setActionError(null); setActionSuccess(null); statusMutation.mutate(); }}>{statusMutation.isPending ? "Updating..." : "Apply status update"}</Button>
          </CardContent></Card>}

          {canCollectCod && <Card><CardHeader><CardTitle>Record COD collection</CardTitle><CardDescription>Collected amount must be at least the amount due before delivery.</CardDescription></CardHeader><CardContent className="space-y-3">
            <div className="space-y-2"><Label htmlFor="cod-amount">Amount collected (BDT)</Label><Input id="cod-amount" type="number" min={cod?.amountDue ?? parcel.totalCollectableAmount} step="1" value={amountCollected} onChange={(e) => setAmountCollected(e.target.value)} /><p className="text-xs text-muted-foreground">Amount due: {formatMoney(cod?.amountDue ?? parcel.totalCollectableAmount)}</p></div>
            <Button disabled={!amountCollected || codMutation.isPending} onClick={() => { setActionError(null); setActionSuccess(null); codMutation.mutate(); }}>{codMutation.isPending ? "Saving..." : "Record collection"}</Button>
          </CardContent></Card>}
        </div>
      </div>

      <Modal open={cancelOpen} title="Cancel parcel" description="This action cannot be undone. Provide a reason for the cancellation." onClose={() => setCancelOpen(false)} footer={<><Button variant="outline" onClick={() => setCancelOpen(false)}>Keep parcel</Button><Button variant="default" className="bg-red-600 hover:bg-red-700" disabled={cancelReason.trim().length < 3 || cancelMutation.isPending} onClick={() => cancelMutation.mutate()}>{cancelMutation.isPending ? "Cancelling..." : "Confirm cancellation"}</Button></>}>
        <div className="space-y-2"><Label htmlFor="cancel-reason">Reason</Label><Input id="cancel-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Reason for cancellation" /><FieldError message={cancelReason && cancelReason.trim().length < 3 ? "Reason must be at least 3 characters" : undefined} /></div>
      </Modal>
    </DashboardShell>
  );
}

export default function ParcelDetailPage() { return <RoleGuard allow={["operator"]}><Detail /></RoleGuard>; }
