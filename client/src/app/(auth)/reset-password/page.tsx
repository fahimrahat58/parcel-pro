"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { zodFormResolver } from "@/lib/zod-resolver";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { RedirectIfAuthenticated } from "@/components/auth/guards";
import { resetPasswordSchema, type ResetPasswordValues } from "@/schemas/auth";
import { resetPassword } from "@/services/auth.service";
import { ApiClientError } from "@/lib/api-client";

function ResetPasswordForm() {
  const search = useSearchParams();
  const tokenFromUrl = (search.get("token") ?? "").trim();
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const form = useForm<ResetPasswordValues>({
    resolver: zodFormResolver<ResetPasswordValues>(resetPasswordSchema),
    defaultValues: { token: tokenFromUrl, newPassword: "", confirmPassword: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const res = await resetPassword({ token: values.token, newPassword: values.newPassword });
      setSuccessMessage(res.message || "Password reset successful. You can now sign in.");
      form.reset({ token: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      if (err instanceof ApiClientError) setServerError(err.message || "Unable to reset password.");
      else setServerError("Unable to reset password. Please try again.");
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
            <CardTitle>Choose a new password</CardTitle>
            <CardDescription>Use the reset token from your email to set a new password.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              {serverError && <Alert variant="error" message={serverError} />}
              {successMessage && <Alert variant="success" title="Password updated" message={successMessage} />}
              <div className="space-y-2">
                <Label htmlFor="token">Reset token</Label>
                <Input id="token" autoComplete="off" {...form.register("token")} aria-invalid={!!form.formState.errors.token} />
                <FieldError message={form.formState.errors.token?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">New password</Label>
                <Input id="newPassword" type="password" autoComplete="new-password" {...form.register("newPassword")} aria-invalid={!!form.formState.errors.newPassword} />
                <FieldError message={form.formState.errors.newPassword?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm new password</Label>
                <Input id="confirmPassword" type="password" autoComplete="new-password" {...form.register("confirmPassword")} aria-invalid={!!form.formState.errors.confirmPassword} />
                <FieldError message={form.formState.errors.confirmPassword?.message} />
              </div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Resetting..." : "Reset password"}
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

export default function ResetPasswordPage() {
  return (
    <RedirectIfAuthenticated>
      <Suspense fallback={<main className="min-h-screen bg-background" />}>
        <ResetPasswordForm />
      </Suspense>
    </RedirectIfAuthenticated>
  );
}
