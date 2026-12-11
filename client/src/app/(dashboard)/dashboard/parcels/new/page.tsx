"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, HelperText, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { zodFormResolver } from "@/lib/zod-resolver";
import { ApiClientError } from "@/lib/api-client";
import { bookingSchema, type BookingValues } from "@/schemas/parcel";
import * as parcelsService from "@/services/parcels.service";
import { formatMoney } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Could not book parcel."; }

function NewParcel() {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const branchesQuery = useQuery({ queryKey: ["booking-branches"], queryFn: parcelsService.listBookingBranches });
  const form = useForm<BookingValues>({
    resolver: zodFormResolver<BookingValues>(bookingSchema),
    defaultValues: { originBranchId: "", destinationBranchId: "", parcelType: "parcel", weightKg: 1, paymentType: "prepaid", codAmount: 0, sender: { name: "", phone: "", address: "" }, receiver: { name: "", phone: "", address: "" } },
  });
  const originBranchId = useWatch({ control: form.control, name: "originBranchId" });
  const destinationBranchId = useWatch({ control: form.control, name: "destinationBranchId" });
  const weightKg = useWatch({ control: form.control, name: "weightKg" });
  const paymentType = useWatch({ control: form.control, name: "paymentType" });

  useEffect(() => { if (paymentType === "prepaid") form.setValue("codAmount", 0); }, [paymentType, form]);

  const quoteInput = useMemo(() => {
    const w = Number(weightKg);
    if (!originBranchId || !destinationBranchId || !Number.isFinite(w) || w <= 0 || w > 50) return null;
    return { originBranchId, destinationBranchId, weightKg: w };
  }, [originBranchId, destinationBranchId, weightKg]);

  const quoteQuery = useQuery({ queryKey: ["parcel-quote", quoteInput], queryFn: () => parcelsService.quoteParcel(quoteInput!), enabled: !!quoteInput });
  const createMutation = useMutation({ mutationFn: parcelsService.createParcel, onSuccess: (parcel) => router.push(`/dashboard/parcels/${parcel.id}`), onError: (e) => setSubmitError(err(e)) });

  const onSubmit = (values: BookingValues) => {
    setSubmitError(null);
    const idempotencyKey = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;
    createMutation.mutate({ ...values, ...(idempotencyKey ? { idempotencyKey } : {}), codAmount: values.paymentType === "cod" ? values.codAmount : 0 });
  };

  const branches = branchesQuery.data ?? [];

  return (
    <DashboardShell title="Book a parcel" description="Delivery charges are calculated by the server. You will see the final quote before submitting.">
      {submitError && <Alert variant="error" title="Booking failed" message={submitError} />}
      <form className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <div className="space-y-6">
          <Card><CardHeader><CardTitle>Route and parcel</CardTitle><CardDescription>Choose active branches and parcel details.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="originBranchId">Origin branch</Label><Select id="originBranchId" {...form.register("originBranchId")}><option value="">Select origin branch</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code}){b.district ? ` ? ${b.district}` : ""}</option>)}</Select><FieldError message={form.formState.errors.originBranchId?.message} /></div>
            <div className="space-y-2"><Label htmlFor="destinationBranchId">Destination branch</Label><Select id="destinationBranchId" {...form.register("destinationBranchId")}><option value="">Select destination branch</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code}){b.district ? ` ? ${b.district}` : ""}</option>)}</Select><FieldError message={form.formState.errors.destinationBranchId?.message} /></div>
            <div className="space-y-2"><Label htmlFor="parcelType">Parcel type</Label><Select id="parcelType" {...form.register("parcelType")}><option value="parcel">Parcel</option><option value="document">Document</option><option value="fragile">Fragile</option><option value="electronics">Electronics</option><option value="other">Other</option></Select><FieldError message={form.formState.errors.parcelType?.message} /></div>
            <div className="space-y-2"><Label htmlFor="weightKg">Weight (kg)</Label><Input id="weightKg" type="number" step="0.01" min="0.01" max="50" {...form.register("weightKg")} /><FieldError message={form.formState.errors.weightKg?.message} /></div>
            <div className="space-y-2"><Label htmlFor="paymentType">Payment type</Label><Select id="paymentType" {...form.register("paymentType")}><option value="prepaid">Prepaid (pay online with SSLCommerz)</option><option value="cod">Cash on delivery</option></Select><FieldError message={form.formState.errors.paymentType?.message} /></div>
            <div className="space-y-2"><Label htmlFor="codAmount">COD amount (BDT)</Label><Input id="codAmount" type="number" step="1" min="0" disabled={paymentType !== "cod"} {...form.register("codAmount")} /><HelperText>For COD parcels, receiver pays delivery fee + this amount.</HelperText><FieldError message={form.formState.errors.codAmount?.message} /></div>
          </CardContent></Card>

          <Card><CardHeader><CardTitle>Sender</CardTitle><CardDescription>Provide pickup/sender contact details.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="sender-name">Sender name</Label><Input id="sender-name" {...form.register("sender.name")} /><FieldError message={form.formState.errors.sender?.name?.message} /></div>
            <div className="space-y-2"><Label htmlFor="sender-phone">Sender phone</Label><Input id="sender-phone" {...form.register("sender.phone")} /><FieldError message={form.formState.errors.sender?.phone?.message} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="sender-address">Sender address</Label><Input id="sender-address" {...form.register("sender.address")} /><FieldError message={form.formState.errors.sender?.address?.message} /></div>
          </CardContent></Card>

          <Card><CardHeader><CardTitle>Receiver</CardTitle><CardDescription>Provide delivery contact details.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="receiver-name">Receiver name</Label><Input id="receiver-name" {...form.register("receiver.name")} /><FieldError message={form.formState.errors.receiver?.name?.message} /></div>
            <div className="space-y-2"><Label htmlFor="receiver-phone">Receiver phone</Label><Input id="receiver-phone" {...form.register("receiver.phone")} /><FieldError message={form.formState.errors.receiver?.phone?.message} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="receiver-address">Receiver address</Label><Input id="receiver-address" {...form.register("receiver.address")} /><FieldError message={form.formState.errors.receiver?.address?.message} /></div>
          </CardContent></Card>
        </div>

        <div className="space-y-6">
          <Card><CardHeader><CardTitle>Server quote</CardTitle><CardDescription>Calculated from active branch districts and weight.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm">
            {!quoteInput ? <p className="text-muted-foreground">Select origin, destination, and a valid weight to see the quote.</p>
              : quoteQuery.isLoading ? <p className="text-muted-foreground">Calculating price...</p>
              : quoteQuery.isError ? <Alert variant="error" message={err(quoteQuery.error)} />
              : quoteQuery.data ? (
                <div className="space-y-2">
                  <div className="flex justify-between"><span className="text-muted-foreground">Base charge</span><span>{formatMoney(quoteQuery.data.baseCharge)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Additional weight</span><span>{formatMoney(quoteQuery.data.additionalCharge)}</span></div>
                  <div className="flex justify-between border-t border-border pt-2 font-semibold text-foreground"><span>Delivery charge</span><span>{formatMoney(quoteQuery.data.deliveryCharge)}</span></div>
                  {paymentType === "cod" && <div className="flex justify-between text-muted-foreground"><span>COD amount</span><span>{formatMoney(Number(form.getValues("codAmount") || 0))}</span></div>}
                  {paymentType === "cod" && <div className="flex justify-between border-t border-border pt-2 font-semibold text-foreground"><span>Total collectable</span><span>{formatMoney(quoteQuery.data.deliveryCharge + Number(form.getValues("codAmount") || 0))}</span></div>}
                  <p className="text-xs text-muted-foreground">Pricing is enforced by the backend at booking time. This quote is informational.</p>
                </div>
              ) : null}
          </CardContent></Card>

          {paymentType === "prepaid" && <Alert variant="info" title="Prepaid payment" message="After booking, you can pay the server-calculated delivery charge securely through SSLCommerz from the parcel details page. The parcel is marked paid only after server-side gateway validation." />}
          <div className="flex gap-3">
            <Button type="submit" disabled={createMutation.isPending || branchesQuery.isLoading}>{createMutation.isPending ? "Booking..." : "Confirm booking"}</Button>
            <Button type="button" variant="outline" asChild><Link href="/dashboard/parcels">Cancel</Link></Button>
          </div>
        </div>
      </form>
    </DashboardShell>
  );
}

export default function NewParcelPage() { return <RoleGuard allow={["customer"]}><NewParcel /></RoleGuard>; }
