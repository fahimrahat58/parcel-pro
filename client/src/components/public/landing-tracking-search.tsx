"use client";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiClientError } from "@/lib/api-client";
import { trackingSchema } from "@/schemas/parcel";
import * as parcelsService from "@/services/parcels.service";
import { ParcelTimeline, StatusBadge, formatDate } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Could not find tracking information."; }

export function LandingTrackingSearch() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (trackingId: string) => parcelsService.trackParcel(trackingId),
    onError: (e) => setFormError(err(e)),
  });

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
    <Card className="border-border/70 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2 text-primary"><Search className="h-5 w-5" aria-hidden="true" /></div>
          <div>
            <CardTitle>Quick tracking</CardTitle>
            <CardDescription>Enter your tracking ID to see the latest public status.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="space-y-3" onSubmit={submit} noValidate>
          <div className="space-y-2">
            <Label htmlFor="landing-tracking-id">Tracking ID</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id="landing-tracking-id" placeholder="PPABCD23456EF" value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} autoCapitalize="characters" />
              <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Checking..." : "Track"}</Button>
            </div>
            <FieldError message={fieldError} />
          </div>
        </form>
        {formError && <Alert variant="error" title="Tracking unavailable" message={formError} />}
        {tracking && (
          <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={tracking.status} />
                <span className="text-sm text-muted-foreground">Updated {formatDate(tracking.updatedAt)}</span>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => router.push("/track")}>Open tracking page</Button>
            </div>
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div><p className="text-muted-foreground">Origin</p><p className="font-medium text-foreground">{tracking.originBranch?.name ?? "?"}{tracking.originBranch?.district ? ` (${tracking.originBranch.district})` : ""}</p></div>
              <div><p className="text-muted-foreground">Destination</p><p className="font-medium text-foreground">{tracking.destinationBranch?.name ?? "?"}{tracking.destinationBranch?.district ? ` (${tracking.destinationBranch.district})` : ""}</p></div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Recent timeline</p>
              <ParcelTimeline events={tracking.timeline.slice(-3)} />
            </div>
            <p className="text-xs text-muted-foreground">Public tracking shows status and sanitized route information only.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
