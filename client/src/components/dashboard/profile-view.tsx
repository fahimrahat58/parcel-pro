"use client";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/field";
import { ApiClientError } from "@/lib/api-client";
import { zodFormResolver } from "@/lib/zod-resolver";
import * as authService from "@/services/auth.service";
import type { ReactNode } from "react";

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be at most 100 characters"),
  phone: z.string().trim().max(30, "Phone must be at most 30 characters").regex(/^[0-9+\-\s()]*$/, "Use a valid phone number").optional().or(z.literal("")),
  profileImageUrl: z.string().trim().max(300000, "Image is too large").optional().or(z.literal("")).refine((v) => {
    if (!v) return true;
    if (/^https?:\/\/.+/i.test(v)) return true;
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-z0-9+/=\s]+$/i.test(v)) return true;
    return false;
  }, "Use an https image URL or upload a PNG/JPG/WEBP image"),
});
type ProfileValues = z.infer<typeof profileSchema>;

function ProfileView({ title, description, canEdit }: { title: string; description: string; canEdit?: boolean }) {
  const { user, logout, logoutAll, refreshMe } = useAuth();
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const form = useForm<ProfileValues>({
    resolver: zodFormResolver<ProfileValues>(profileSchema),
    defaultValues: { name: user?.name ?? "", phone: user?.phone ?? "", profileImageUrl: user?.profileImageUrl ?? "" },
  });

  useEffect(() => {
    if (user) form.reset({ name: user.name, phone: user.phone ?? "", profileImageUrl: user.profileImageUrl ?? "" });
  }, [user, form]);

  const mutation = useMutation({
    mutationFn: authService.updateMyProfile,
    onSuccess: async () => {
      setSaveError(null);
      setSaveMessage("Profile updated.");
      await refreshMe();
    },
    onError: (e) => {
      setSaveMessage(null);
      setSaveError(e instanceof ApiClientError ? e.message : "Unable to update profile.");
    },
  });

  if (!user) return null;
  const rows: Array<[string, ReactNode]> = [
    ["Name", user.name],
    ["Email", user.email],
    ["Phone", user.phone || "-"],
    ["Role", <Badge key="role" variant="default" className="capitalize">{user.role}</Badge>],
    ["Status", <Badge key="status" variant={user.status === "active" ? "success" : "warning"}>{user.status}</Badge>],
    ["Branch", user.branchId ? user.branchId : "-"],
    ["Email verified", user.isEmailVerified ? "Yes" : "No"],
    ["Password change required", user.mustChangePassword ? "Yes" : "No"],
  ];

  const handleLogoutAll = async () => {
    setSessionError(null);
    setLoggingOutAll(true);
    try {
      await logoutAll();
    } catch {
      setSessionError("Could not confirm sign-out on all devices. Local session was cleared.");
    } finally {
      setLoggingOutAll(false);
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSaveMessage(null);
    setSaveError(null);
    await mutation.mutateAsync({
      name: values.name.trim(),
      phone: values.phone?.trim() ? values.phone.trim() : null,
      profileImageUrl: values.profileImageUrl?.trim() ? values.profileImageUrl.trim() : null,
    });
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      form.setError("profileImageUrl", { message: "Use a PNG, JPG, or WEBP image." });
      return;
    }
    if (file.size > 250_000) {
      form.setError("profileImageUrl", { message: "Image is too large. Use an image under 250 KB or paste an https URL." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      form.setValue("profileImageUrl", result, { shouldDirty: true, shouldValidate: true });
    };
    reader.readAsDataURL(file);
  };

  return (
    <DashboardShell title={title} description={description}>
      <div className="space-y-6 max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>Profile details</CardTitle>
            <CardDescription>{canEdit ? "Update your own name, phone, and profile picture. Email, role, status, and branch are managed by the system/admin." : "Information from your authenticated account."}</CardDescription>
          </CardHeader>
          <CardContent>
            {user.profileImageUrl && (
              <div className="mb-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={user.profileImageUrl} alt={`${user.name} profile`} className="h-20 w-20 rounded-full border border-border object-cover" />
              </div>
            )}
            <dl className="divide-y divide-border">
              {rows.map(([label, value]) => (
                <div key={label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-medium text-foreground break-all sm:text-right">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        {canEdit && (
          <Card>
            <CardHeader>
              <CardTitle>Edit profile</CardTitle>
              <CardDescription>Only your own customer profile is updated. Protected account fields cannot be changed here.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {saveMessage && <Alert variant="success" title="Saved" message={saveMessage} />}
              {saveError && <Alert variant="error" title="Update failed" message={saveError} />}
              <form className="space-y-4" onSubmit={onSubmit} noValidate>
                <div className="space-y-2"><Label htmlFor="name">Name</Label><Input id="name" {...form.register("name")} /><FieldError message={form.formState.errors.name?.message} /></div>
                <div className="space-y-2"><Label htmlFor="phone">Phone</Label><Input id="phone" {...form.register("phone")} placeholder="e.g. 017XXXXXXXX" /><FieldError message={form.formState.errors.phone?.message} /></div>
                <div className="space-y-2"><Label htmlFor="profileImageUrl">Profile picture URL (optional)</Label><Input id="profileImageUrl" {...form.register("profileImageUrl")} placeholder="https://..." /><FieldError message={form.formState.errors.profileImageUrl?.message} /></div>
                <div className="space-y-2"><Label htmlFor="profileImageFile">Or upload small image</Label><Input id="profileImageFile" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void onFile(e.target.files?.[0])} /><p className="text-xs text-muted-foreground">PNG/JPG/WEBP, max 250 KB. Uploaded images are saved as a data image in your profile record.</p></div>
                <div className="flex gap-2">
                  <Button type="submit" disabled={mutation.isPending || form.formState.isSubmitting}>{mutation.isPending ? "Saving..." : "Save profile"}</Button>
                  <Button type="button" variant="outline" onClick={() => form.reset({ name: user.name, phone: user.phone ?? "", profileImageUrl: user.profileImageUrl ?? "" })}>Reset</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Session security</CardTitle>
            <CardDescription>Manage active sessions for this account.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {sessionError && <Alert variant="error" message={sessionError} />}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => void logout()}>Sign out this device</Button>
              <Button variant="default" className="bg-red-600 hover:bg-red-700" disabled={loggingOutAll} onClick={() => void handleLogoutAll()}>
                {loggingOutAll ? "Signing out..." : "Sign out all devices"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">&ldquo;Sign out all devices&rdquo; invalidates active sessions on other devices. You will need to sign in again.</p>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}

export function CustomerProfile() { return <ProfileView title="Profile" description="Your customer account details." canEdit />; }
export function OperatorProfile() { return <ProfileView title="Profile" description="Your operator account details." />; }
export function AdminProfile() { return <ProfileView title="Profile" description="Your administrator account details." />; }
