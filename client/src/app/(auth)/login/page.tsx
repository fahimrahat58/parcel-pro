"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { loginSchema, type LoginValues } from "@/schemas/auth";
import { loginCustomer } from "@/services/auth.service";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import { safeNextPath } from "@/lib/navigation";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get("next");
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm<LoginValues>({ resolver: zodFormResolver<LoginValues>(loginSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await loginCustomer(values);
      login({ accessToken: res.data.accessToken, user: res.data.user });
      const dest = safeNextPath(next, getDefaultRoute(res.data.user.role));
      router.replace(dest);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) setServerError(err.message || "Unable to sign in.");
      else setServerError("Unable to sign in. Please try again.");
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
            <CardTitle>Customer sign in</CardTitle>
            <CardDescription>Sign in to manage your parcels and profile.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              {serverError && <Alert variant="error" message={serverError} />}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" {...form.register("email")} aria-invalid={!!form.formState.errors.email} />
                <FieldError message={form.formState.errors.email?.message} />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/forgot-password" className="text-xs font-medium text-primary hover:underline">Forgot password?</Link>
                </div>
                <Input id="password" type="password" autoComplete="current-password" {...form.register("password")} aria-invalid={!!form.formState.errors.password} />
                <FieldError message={form.formState.errors.password?.message} />
              </div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Signing in..." : "Sign in"}
              </Button>
            </form>
            <div className="mt-6 space-y-2 text-center text-sm text-muted-foreground">
              <p>New customer? <Link href="/register" className="font-medium text-primary hover:underline">Create an account</Link></p>
              <p>Staff member? <Link href="/staff-login" className="font-medium text-primary hover:underline">Go to staff sign in</Link></p>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <RedirectIfAuthenticated>
      <Suspense fallback={<main className="min-h-screen bg-background" />}>
        <LoginForm />
      </Suspense>
    </RedirectIfAuthenticated>
  );
}