"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodFormResolver } from "@/lib/zod-resolver";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { RedirectIfAuthenticated } from "@/components/auth/guards";
import { forgotPasswordSchema, type ForgotPasswordValues } from "@/schemas/auth";
import { forgotPassword } from "@/services/auth.service";
import { ApiClientError } from "@/lib/api-client";

function ForgotPasswordForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const form = useForm<ForgotPasswordValues>({
    resolver: zodFormResolver<ForgotPasswordValues>(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const res = await forgotPassword(values);
      setSuccessMessage(res.message || "If the account is eligible, password reset instructions have been sent.");
      form.reset();
    } catch (err) {
      if (err instanceof ApiClientError) setServerError(err.message || "Unable to process request.");
      else setServerError("Unable to process request. Please try again.");
    }
  });

  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <Link href="/" className="mx-auto flex items-center gap-2 font-semibold text-foreground">
          <Truck className="h-5 w-5 text-primary" aria-hidden="true" /> ParcelPro
        </Link>
        <Card>
          <CardHeader>
            <CardTitle>Reset your password</CardTitle>
            <CardDescription>Enter your customer account email. If eligible, we will send reset instructions.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              {serverError && <Alert variant="error" message={serverError} />}
              {successMessage && <Alert variant="success" title="Request received" message={successMessage} />}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" {...form.register("email")} aria-invalid={!!form.formState.errors.email} />
                <FieldError message={form.formState.errors.email?.message} />
              </div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Submitting..." : "Send reset instructions"}
              </Button>
            </form>
            <div className="mt-6 space-y-2 text-center text-sm text-muted-foreground">
              <p><Link href="/login" className="font-medium text-primary hover:underline">Back to sign in</Link></p>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function ForgotPasswordPage() {
  return <RedirectIfAuthenticated><ForgotPasswordForm /></RedirectIfAuthenticated>;
}
