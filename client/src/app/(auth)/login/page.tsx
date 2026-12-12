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
import { googleLogin, loginCustomer } from "@/services/auth.service";
import { useAuth, getDefaultRoute } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import { safeNextPath } from "@/lib/navigation";
import { GoogleSignInButton } from "@/components/auth/google-sign-in";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get("next");
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [googlePending, setGooglePending] = useState(false);
  const form = useForm<LoginValues>({ resolver: zodFormResolver<LoginValues>(loginSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await loginCustomer(values);
      login({ accessToken: res.data.accessToken, user: res.data.user });
      router.replace(safeNextPath(next, getDefaultRoute(res.data.user.role)));
    } catch (e) {
      setServerError(e instanceof ApiClientError ? e.message : "Sign in failed. Please try again.");
    }
  });

  const handleGoogle = async (idToken: string) => {
    setServerError(null);
    setGooglePending(true);
    try {
      const res = await googleLogin({ idToken });
      login({ accessToken: res.data.accessToken, user: res.data.user });
      router.replace(safeNextPath(next, getDefaultRoute(res.data.user.role)));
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
          <p className="text-sm text-muted-foreground">Customer sign in</p>
        </div>
        <Card>
          <CardHeader><CardTitle>Welcome back</CardTitle><CardDescription>Sign in to book and track your parcels.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              {serverError && <Alert variant="error" title="Sign in failed" message={serverError} />}
              <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" {...form.register("email")} /><FieldError message={form.formState.errors.email?.message} /></div>
              <div className="space-y-2"><div className="flex items-center justify-between"><Label htmlFor="password">Password</Label><Link href="/forgot-password" className="text-xs text-primary hover:underline">Forgot password?</Link></div><Input id="password" type="password" autoComplete="current-password" {...form.register("password")} /><FieldError message={form.formState.errors.password?.message} /></div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting || googlePending}>{form.formState.isSubmitting ? "Signing in..." : "Sign in"}</Button>
            </form>
            <div className="relative"><div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div><div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">Or continue with</span></div></div>
            <GoogleSignInButton onCredential={handleGoogle} disabled={form.formState.isSubmitting || googlePending} />
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">No account? <Link href="/register" className="font-medium text-primary hover:underline">Create one</Link></p>
        <p className="text-center text-sm text-muted-foreground">Staff member? <Link href="/staff-login" className="font-medium text-primary hover:underline">Staff sign in</Link></p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <RedirectIfAuthenticated><Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}><LoginForm /></Suspense></RedirectIfAuthenticated>;
}
