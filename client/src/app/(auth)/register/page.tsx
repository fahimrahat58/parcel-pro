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
import { registerSchema, type RegisterValues } from "@/schemas/auth";
import { registerCustomer } from "@/services/auth.service";
import { ApiClientError } from "@/lib/api-client";

function RegisterForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const form = useForm<RegisterValues>({
    resolver: zodFormResolver<RegisterValues>(registerSchema),
    defaultValues: { name: "", email: "", phone: "", password: "", confirmPassword: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await registerCustomer({
        name: values.name,
        email: values.email,
        password: values.password,
        ...(values.phone?.trim() ? { phone: values.phone.trim() } : {}),
      });
      setSuccess(true);
      form.reset();
    } catch (err) {
      if (err instanceof ApiClientError) setServerError(err.message || "Unable to create account.");
      else setServerError("Unable to create account. Please try again.");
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
            <CardTitle>Create customer account</CardTitle>
            <CardDescription>Register to book and track parcels with ParcelPro.</CardDescription>
          </CardHeader>
          <CardContent>
            {success ? (
              <div className="space-y-4">
                <Alert variant="success" title="Request received" message="If the account can be created, you can now sign in with your email and password." />
                <Button asChild className="w-full"><Link href="/login">Go to sign in</Link></Button>
              </div>
            ) : (
              <form className="space-y-4" onSubmit={onSubmit} noValidate>
                {serverError && <Alert variant="error" message={serverError} />}
                <div className="space-y-2">
                  <Label htmlFor="name">Full name</Label>
                  <Input id="name" autoComplete="name" {...form.register("name")} />
                  <FieldError message={form.formState.errors.name?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
                  <FieldError message={form.formState.errors.email?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone (optional)</Label>
                  <Input id="phone" autoComplete="tel" {...form.register("phone")} />
                  <FieldError message={form.formState.errors.phone?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
                  <FieldError message={form.formState.errors.password?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm password</Label>
                  <Input id="confirmPassword" type="password" autoComplete="new-password" {...form.register("confirmPassword")} />
                  <FieldError message={form.formState.errors.confirmPassword?.message} />
                </div>
                <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? "Creating account..." : "Create account"}
                </Button>
              </form>
            )}
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return <RedirectIfAuthenticated><RegisterForm /></RedirectIfAuthenticated>;
}