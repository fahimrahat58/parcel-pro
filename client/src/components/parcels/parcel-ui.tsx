"use client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Parcel, ParcelEvent, ParcelStatus, PublicTracking } from "@/types/api";

export function statusLabel(status: ParcelStatus | string) {
  return String(status).replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

export function StatusBadge({ status }: { status: ParcelStatus | string }) {
  const variant = status === "delivered" ? "success"
    : status === "cancelled" ? "danger"
    : status === "delivery_failed" ? "warning"
    : status === "out_for_delivery" ? "default"
    : "muted";
  return <Badge variant={variant as "success"|"danger"|"warning"|"default"|"muted"} className="capitalize">{statusLabel(status)}</Badge>;
}

export function formatMoney(amount: number) {
  return `?${amount.toLocaleString("en-BD")}`;
}

export function formatDate(value?: string) {
  if (!value) return "?";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString();
}

export function ParcelTimeline({ events }: { events: Array<ParcelEvent | PublicTracking["timeline"][number]> }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">No timeline events yet.</p>;
  return (
    <ol className="space-y-4">
      {events.map((event, idx) => {
        const label = "statusLabel" in event && event.statusLabel ? event.statusLabel : "status" in event && event.status ? statusLabel(event.status) : statusLabel(event.type);
        return (
          <li key={"id" in event ? event.id : `${event.type}-${event.occurredAt}-${idx}`} className="flex gap-3">
            <div className="mt-1 flex flex-col items-center">
              <span className="h-2.5 w-2.5 rounded-full bg-primary" aria-hidden="true" />
              {idx < events.length - 1 && <span className="mt-1 h-full min-h-6 w-px bg-border" aria-hidden="true" />}
            </div>
            <div className="pb-2">
              <p className="text-sm font-medium text-foreground">{label}</p>
              {"note" in event && event.note && <p className="mt-1 text-sm text-muted-foreground">{event.note}</p>}
              <p className="mt-1 text-xs text-muted-foreground">{formatDate(event.occurredAt)}{"actorRole" in event && event.actorRole ? ` ? ${event.actorRole}` : ""}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ParcelSummaryCards({ parcel }: { parcel: Parcel }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Status</CardTitle></CardHeader><CardContent><StatusBadge status={parcel.status} /><p className="mt-2 text-xs text-muted-foreground">Tracking: {parcel.trackingId}</p></CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Delivery charge</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold text-foreground">{formatMoney(parcel.deliveryCharge)}</p><p className="mt-1 text-xs text-muted-foreground">Weight {parcel.weightKg} kg</p></CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">COD / collection</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold text-foreground">{parcel.paymentType === "cod" ? formatMoney(parcel.totalCollectableAmount) : "Prepaid"}</p><p className="mt-1 text-xs text-muted-foreground">{parcel.paymentType === "cod" ? `COD ${statusLabel(parcel.codStatus)}` : `Payment ${statusLabel(parcel.paymentStatus)}`}</p></CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Route</CardTitle></CardHeader><CardContent><p className="text-sm font-medium text-foreground">{parcel.originBranch?.name ?? parcel.originBranchId.slice(-6).toUpperCase()} ? {parcel.destinationBranch?.name ?? parcel.destinationBranchId.slice(-6).toUpperCase()}</p><p className="mt-1 text-xs text-muted-foreground">Current: {parcel.currentBranch?.name ?? parcel.currentBranchId.slice(-6).toUpperCase()}</p></CardContent></Card>
    </div>
  );
}
