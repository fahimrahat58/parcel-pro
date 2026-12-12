"use client";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PublicHeader } from "@/components/layout/public-header";
import { ApiClientError } from "@/lib/api-client";
import { trackingSchema } from "@/schemas/parcel";
import * as parcelsService from "@/services/parcels.service";
import { ParcelTimeline, StatusBadge, formatDate } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Could not find tracking information."; }

export default function TrackPage() {
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: (trackingId: string) => parcelsService.trackParcel(trackingId), onError: (e) => setFormError(err(e)) });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = trackingSchema.safeParse({ trackingId: value });
    if (!parsed.success) { setFieldError(parsed.error.issues[0]?.message ?? "Invalid tracking ID"); return; }
    setFieldError(undefined);
    mutation.mutate(parsed.data.trackingId);
  };

  const tracking = mutation.data;
  return (
    <main className="min-h-screen bg-background">
      <PublicHeader />
      <div className="mx-auto w-full max-w-4xl px-6 py-12 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary"><Search className="h-5 w-5" aria-hidden="true" /></div>
                <div><CardTitle>Track a parcel</CardTitle><CardDescription>Enter a ParcelPro tracking ID to see the current status.</CardDescription></div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <form className="space-y-3" onSubmit={submit} noValidate>
                <div className="space-y-2"><Label htmlFor="trackingId">Tracking ID</Label><Input id="trackingId" placeholder="PPABCD23456EF" value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} autoCapitalize="characters" /><FieldError message={fieldError} /></div>
                <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Checking..." : "Track parcel"}</Button>
              </form>
              {formError && <Alert variant="error" title="Tracking unavailable" message={formError} />}
              <p className="text-xs text-muted-foreground">Public tracking shows status and a sanitized route timeline only. Private contact, address, payment, and internal staff details are not exposed.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Tracking result</CardTitle><CardDescription>{tracking ? `Tracking ID ${tracking.trackingId}` : "A result will appear after you search."}</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              {!tracking ? <p className="text-sm text-muted-foreground">No tracking lookup yet.</p> : (
                <>
                  <div className="flex flex-wrap items-center gap-3"><StatusBadge status={tracking.status} /><span className="text-sm text-muted-foreground">Updated {formatDate(tracking.updatedAt)}</span></div>
                  <div className="grid gap-3 text-sm sm:grid-cols-2">
                    <div><p className="text-muted-foreground">Booking date</p><p className="font-medium text-foreground">{formatDate(tracking.bookingDate)}</p></div>
                    <div><p className="text-muted-foreground">Estimated delivery</p><p className="font-medium text-foreground">{tracking.estimatedDeliveryDate ? formatDate(tracking.estimatedDeliveryDate) : "Not available"}</p></div>
                    <div><p className="text-muted-foreground">Origin</p><p className="font-medium text-foreground">{tracking.originBranch?.name ?? "?"}{tracking.originBranch?.district ? ` (${tracking.originBranch.district})` : ""}</p></div>
                    <div><p className="text-muted-foreground">Destination</p><p className="font-medium text-foreground">{tracking.destinationBranch?.name ?? "?"}{tracking.destinationBranch?.district ? ` (${tracking.destinationBranch.district})` : ""}</p></div>
                    <div className="sm:col-span-2"><p className="text-muted-foreground">Current branch</p><p className="font-medium text-foreground">{tracking.currentBranch?.name ?? "?"}{tracking.currentBranch?.district ? ` (${tracking.currentBranch.district})` : ""}</p></div>
                  </div>
                  <div><p className="mb-3 text-sm font-medium text-foreground">Timeline</p><ParcelTimeline events={tracking.timeline} /></div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
