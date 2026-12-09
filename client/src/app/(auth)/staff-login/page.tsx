"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { RedirectIfAuthenticated } from "@/components/auth/guards";
import { loginSchema, type LoginValues } from "@/schemas/auth";
import { staffLogin } from "@/services/auth.service";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import { zodFormResolver } from "@/lib/zod-resolver";
import { safeNextPath } from "@/lib/navigation";

function StaffLoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get("next");
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm<LoginValues>({ resolver: zodFormResolver<LoginValues>(loginSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await staffLogin(values);
      login({ accessToken: res.data.accessToken, user: res.data.user });
      const role = res.data.user.role;
      const fallback = getDefaultRoute(role);
      const dest = safeNextPath(next, fallback);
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
            <CardTitle>Staff sign in</CardTitle>
            <CardDescription>Administrators and branch operators sign in here.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              {serverError && <Alert variant="error" message={serverError} />}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
                <FieldError message={form.formState.errors.email?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" autoComplete="current-password" {...form.register("password")} />
                <FieldError message={form.formState.errors.password?.message} />
              </div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Signing in..." : "Sign in"}
              </Button>
            </form>
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Customer? <Link href="/login" className="font-medium text-primary hover:underline">Go to customer sign in</Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function StaffLoginPage() {
  return (
    <RedirectIfAuthenticated>
      <Suspense fallback={<main className="min-h-screen bg-background" />}>
        <StaffLoginForm />
      </Suspense>
    </RedirectIfAuthenticated>
  );
}