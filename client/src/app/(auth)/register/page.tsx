"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { registerSchema, type RegisterValues } from "@/schemas/auth";
import { googleLogin, registerCustomer } from "@/services/auth.service";
import { ApiClientError } from "@/lib/api-client";
import { GoogleSignInButton } from "@/components/auth/google-sign-in";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";

function RegisterForm() {
  const router = useRouter();
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [googlePending, setGooglePending] = useState(false);
  const form = useForm<RegisterValues>({
    resolver: zodFormResolver<RegisterValues>(registerSchema),
    defaultValues: { name: "", email: "", phone: "", password: "", confirmPassword: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    setSuccess(null);
    try {
      const { confirmPassword: _confirmPassword, ...payload } = values; void _confirmPassword;
      await registerCustomer({
        name: payload.name,
        email: payload.email,
        password: payload.password,
        ...(payload.phone ? { phone: payload.phone } : {}),
      });
      setSuccess("Account created. You can now sign in.");
      form.reset();
    } catch (e) {
      setServerError(e instanceof ApiClientError ? e.message : "Registration failed. Please try again.");
    }
  });

  const handleGoogle = async (idToken: string) => {
    setServerError(null);
    setSuccess(null);
    setGooglePending(true);
    try {
      const res = await googleLogin({ idToken });
      login({ accessToken: res.data.accessToken, user: res.data.user });
      router.replace(getDefaultRoute(res.data.user.role));
    } catch (e) {
      setServerError(e instanceof ApiClientError ? e.message : "Google sign-in failed. Please try again.");
    } finally {
      setGooglePending(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Link href="/" className="flex items-center gap-2 font-semibold text-foreground"><Truck className="h-6 w-6 text-primary" aria-hidden="true" /><span className="text-xl">ParcelPro</span></Link>
          <p className="text-sm text-muted-foreground">Create a customer account</p>
        </div>
        <Card>
          <CardHeader><CardTitle>Create account</CardTitle><CardDescription>Book parcels and track deliveries in one place.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              {serverError && <Alert variant="error" title="Registration failed" message={serverError} />}
              {success && <div className="space-y-2"><Alert variant="success" title="Account created" message={success} /><Link className="text-sm font-medium text-primary underline" href="/login">Go to sign in</Link></div>}
              <div className="space-y-2"><Label htmlFor="name">Full name</Label><Input id="name" autoComplete="name" {...form.register("name")} /><FieldError message={form.formState.errors.name?.message} /></div>
              <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" {...form.register("email")} /><FieldError message={form.formState.errors.email?.message} /></div>
              <div className="space-y-2"><Label htmlFor="phone">Phone (optional)</Label><Input id="phone" type="tel" autoComplete="tel" {...form.register("phone")} /><FieldError message={form.formState.errors.phone?.message} /></div>
              <div className="space-y-2"><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="new-password" {...form.register("password")} /><FieldError message={form.formState.errors.password?.message} /></div>
              <div className="space-y-2"><Label htmlFor="confirmPassword">Confirm password</Label><Input id="confirmPassword" type="password" autoComplete="new-password" {...form.register("confirmPassword")} /><FieldError message={form.formState.errors.confirmPassword?.message} /></div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting || googlePending}>{form.formState.isSubmitting ? "Creating account..." : "Create account"}</Button>
            </form>
            <div className="relative"><div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div><div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">Or continue with</span></div></div>
            <GoogleSignInButton onCredential={handleGoogle} disabled={form.formState.isSubmitting || googlePending} />
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link></p>
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return <RedirectIfAuthenticated><Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}><RegisterForm /></Suspense></RedirectIfAuthenticated>;
}
