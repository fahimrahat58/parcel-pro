"use client";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Calculator } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PublicHeader } from "@/components/layout/public-header";
import { ApiClientError } from "@/lib/api-client";
import * as publicService from "@/services/public.service";
import { formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to calculate delivery charge."; }

export default function CalculateChargePage() {
  const [originBranchId, setOrigin] = useState("");
  const [destinationBranchId, setDestination] = useState("");
  const [weightKg, setWeightKg] = useState("1");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const branchesQuery = useQuery({ queryKey: ["public-branches-all"], queryFn: () => publicService.listPublicBranches({ limit: 100 }) });
  const quoteMutation = useMutation({ mutationFn: publicService.quotePublicParcel, onError: (e) => setFormError(err(e)) });

  const branches = branchesQuery.data ?? [];
  const canSubmit = useMemo(() => originBranchId && destinationBranchId && Number(weightKg) > 0, [originBranchId, destinationBranchId, weightKg]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const next: Record<string, string> = {};
    if (!originBranchId) next.originBranchId = "Select an origin branch.";
    if (!destinationBranchId) next.destinationBranchId = "Select a destination branch.";
    const w = Number(weightKg);
    if (!weightKg || !Number.isFinite(w) || w <= 0) next.weightKg = "Enter a weight greater than 0 kg.";
    if (w > 50) next.weightKg = "Weight must be 50 kg or less.";
    setFieldErrors(next);
    if (Object.keys(next).length) return;
    quoteMutation.mutate({ originBranchId, destinationBranchId, weightKg: w });
  };

  const quote = quoteMutation.data;
  return (
    <main className="min-h-screen bg-background">
      <PublicHeader />
      <div className="mx-auto w-full max-w-5xl px-6 py-12 sm:px-8">
        <div className="mb-8 max-w-2xl space-y-2">
          <p className="text-sm font-medium text-primary">Public fee calculator</p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Calculate delivery charge</h1>
          <p className="text-muted-foreground">Select active origin/destination branches and parcel weight. The charge is calculated by the ParcelPro server using the current pricing rules.</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary"><Calculator className="h-5 w-5" aria-hidden="true" /></div>
                <div><CardTitle>Parcel details</CardTitle><CardDescription>All fields are required.</CardDescription></div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {branchesQuery.isError && <Alert variant="error" title="Branches unavailable" message={branchesQuery.error instanceof ApiClientError ? branchesQuery.error.message : "Unable to load active branches."} />}
              <form className="space-y-4" onSubmit={submit} noValidate>
                <div className="space-y-2">
                  <Label htmlFor="origin">Origin branch</Label>
                  <Select id="origin" value={originBranchId} onChange={(e) => setOrigin(e.target.value)} disabled={branchesQuery.isLoading}>
                    <option value="">{branchesQuery.isLoading ? "Loading branches..." : "Select origin branch"}</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code}){b.district ? ` - ${b.district}` : ""}</option>)}
                  </Select>
                  <FieldError message={fieldErrors.originBranchId} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="destination">Destination branch</Label>
                  <Select id="destination" value={destinationBranchId} onChange={(e) => setDestination(e.target.value)} disabled={branchesQuery.isLoading}>
                    <option value="">{branchesQuery.isLoading ? "Loading branches..." : "Select destination branch"}</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code}){b.district ? ` - ${b.district}` : ""}</option>)}
                  </Select>
                  <FieldError message={fieldErrors.destinationBranchId} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="weight">Weight (kg)</Label>
                  <Input id="weight" type="number" min="0.1" max="50" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
                  <FieldError message={fieldErrors.weightKg} />
                </div>
                <Button type="submit" disabled={quoteMutation.isPending || branchesQuery.isLoading || !canSubmit}>{quoteMutation.isPending ? "Calculating..." : "Calculate charge"}</Button>
              </form>
              {formError && <Alert variant="error" title="Calculation failed" message={formError} />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Server quote</CardTitle><CardDescription>Calculated by the server using active branch coverage.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              {!quote ? (
                <p className="text-sm text-muted-foreground">Select branches and weight, then calculate to see the delivery charge.</p>
              ) : (
                <div className="space-y-3 text-sm">
                  <div className="rounded-xl border border-border bg-muted/30 p-4">
                    <p className="text-muted-foreground">Delivery charge</p>
                    <p className="mt-1 text-3xl font-semibold text-foreground">{formatMoney(quote.deliveryCharge)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Currency: {quote.currency}</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><p className="text-muted-foreground">Origin</p><p className="font-medium text-foreground">{quote.originBranch.name} ({quote.originBranch.code})</p></div>
                    <div><p className="text-muted-foreground">Destination</p><p className="font-medium text-foreground">{quote.destinationBranch.name} ({quote.destinationBranch.code})</p></div>
                    <div><p className="text-muted-foreground">Base charge</p><p className="font-medium text-foreground">{formatMoney(quote.baseCharge)}</p></div>
                    <div><p className="text-muted-foreground">Additional weight</p><p className="font-medium text-foreground">{quote.additionalWeightUnits} unit(s) = {formatMoney(quote.additionalCharge)}</p></div>
                  </div>
                  <p className="text-xs text-muted-foreground">Final payable amounts for booked parcels are confirmed by the server during booking/payment.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
