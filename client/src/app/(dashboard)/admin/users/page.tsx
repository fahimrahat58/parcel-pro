"use client";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Modal } from "@/components/ui/modal";
import { useForm } from "react-hook-form";
import { zodFormResolver } from "@/lib/zod-resolver";
import { staffCreateSchema, type StaffCreateValues } from "@/schemas/auth";
import { ApiClientError } from "@/lib/api-client";
import * as usersService from "@/services/users.service";
import * as branchesService from "@/services/branches.service";
import type { AdminUser, UserStatus } from "@/types/api";

function errMessage(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

function UsersPageContent() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [branchTarget, setBranchTarget] = useState<AdminUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState<UserStatus>("suspended");
  const [newBranch, setNewBranch] = useState("");

  const query = useMemo(() => ({ page, limit: 20, ...(search ? { search } : {}), ...(role ? { role: role as "customer"|"operator"|"admin" } : {}), ...(status ? { status: status as UserStatus } : {}) }), [page, search, role, status]);
  const usersQuery = useQuery({ queryKey: ["admin-users", query], queryFn: () => usersService.listUsers(query) });
  const branchesQuery = useQuery({ queryKey: ["admin-branches-options"], queryFn: () => branchesService.listBranches({ limit: 100, isActive: true }) });

  const createForm = useForm<StaffCreateValues>({ resolver: zodFormResolver<StaffCreateValues>(staffCreateSchema), defaultValues: { name: "", email: "", phone: "", role: "operator", branchId: "", password: "", mustChangePassword: true } });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin-users"] });

  const createMutation = useMutation({
    mutationFn: (v: StaffCreateValues) => usersService.createStaffUser({
      name: v.name, email: v.email, role: v.role, password: v.password, mustChangePassword: v.mustChangePassword,
      ...(v.phone?.trim() ? { phone: v.phone.trim() } : {}),
      ...(v.role === "operator" && v.branchId ? { branchId: v.branchId } : {}),
    }),
    onSuccess: () => { setCreateOpen(false); createForm.reset(); setActionError(null); setActionSuccess("Staff user created."); invalidate(); },
    onError: (e) => setActionError(errMessage(e, "Could not create staff user.")),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: UserStatus }) => usersService.updateUserStatus(id, status),
    onSuccess: () => { setStatusTarget(null); setActionError(null); setActionSuccess("Account status updated."); invalidate(); },
    onError: (e) => setActionError(errMessage(e, "Could not update status.")),
  });

  const branchMutation = useMutation({
    mutationFn: ({ id, branchId }: { id: string; branchId: string }) => usersService.assignOperatorBranch(id, branchId),
    onSuccess: () => { setBranchTarget(null); setActionError(null); setActionSuccess("Operator branch updated."); invalidate(); },
    onError: (e) => setActionError(errMessage(e, "Could not assign branch.")),
  });

  const data = usersQuery.data;
  const activeBranches = branchesQuery.data?.items ?? [];

  return (
    <DashboardShell title="Users" description="Manage customers, operators, and administrators.">
      {actionError && <Alert variant="error" title="Action failed" message={actionError} />}
      {actionSuccess && <Alert variant="success" message={actionSuccess} />}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>User directory</CardTitle>
            <CardDescription>Search, filter, and manage accounts using admin-only APIs.</CardDescription>
          </div>
          <Button onClick={() => { setActionError(null); setActionSuccess(null); setCreateOpen(true); }}>Create staff user</Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2"><Label htmlFor="user-search">Search</Label><Input id="user-search" placeholder="Name, email, phone" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
            <div className="space-y-2"><Label htmlFor="user-role">Role</Label><Select id="user-role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option><option value="customer">Customer</option><option value="operator">Operator</option><option value="admin">Admin</option></Select></div>
            <div className="space-y-2"><Label htmlFor="user-status">Status</Label><Select id="user-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="deactivated">Deactivated</option></Select></div>
            <div className="flex items-end"><Button variant="outline" onClick={() => { setSearch(""); setRole(""); setStatus(""); setPage(1); }}>Reset filters</Button></div>
          </div>

          {usersQuery.isLoading ? (
            <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
          ) : usersQuery.isError ? (
            <Alert variant="error" title="Unable to load users" message={errMessage(usersQuery.error, "Please try again.")} />
          ) : !data?.items.length ? (
            <EmptyState title="No users found" description="Try changing filters or create a staff account." />
          ) : (
            <Table>
              <THead><TR><TH>Name</TH><TH>Email</TH><TH>Role</TH><TH>Status</TH><TH>Branch</TH><TH className="text-right">Actions</TH></TR></THead>
              <TBody>
                {data.items.map((u) => (
                  <TR key={u.id}>
                    <TD className="font-medium text-foreground">{u.name}</TD>
                    <TD className="text-muted-foreground">{u.email}</TD>
                    <TD><Badge variant="muted" className="capitalize">{u.role}</Badge></TD>
                    <TD><Badge variant={u.status === "active" ? "success" : u.status === "suspended" ? "warning" : "danger"}>{u.status}</Badge></TD>
                    <TD className="text-muted-foreground">{u.branchId ? u.branchId.slice(-6).toUpperCase() : "—"}</TD>
                    <TD>
                      <div className="flex flex-wrap justify-end gap-2">
                        {u.role === "operator" && <Button variant="outline" size="sm" onClick={() => { setBranchTarget(u); setNewBranch(u.branchId ?? ""); setActionError(null); }}>Assign branch</Button>}
                        <Button variant="outline" size="sm" onClick={() => { setStatusTarget(u); setNewStatus(u.status === "active" ? "suspended" : "active"); setActionError(null); }}>Change status</Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}

          {data && (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-sm text-muted-foreground">Page {data.meta.page} of {data.meta.pages ?? data.meta.totalPages ?? 1} · {data.meta.total} users</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={page >= (data.meta.pages ?? data.meta.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={createOpen} title="Create staff user" description="Admin-managed operator or admin account." onClose={() => setCreateOpen(false)}
        footer={<><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" form="create-staff-form" disabled={createMutation.isPending}>{createMutation.isPending ? "Creating..." : "Create user"}</Button></>}>
        <form id="create-staff-form" className="space-y-4" onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="staff-name">Name</Label><Input id="staff-name" {...createForm.register("name")} /><FieldError message={createForm.formState.errors.name?.message} /></div>
            <div className="space-y-2"><Label htmlFor="staff-email">Email</Label><Input id="staff-email" type="email" {...createForm.register("email")} /><FieldError message={createForm.formState.errors.email?.message} /></div>
            <div className="space-y-2"><Label htmlFor="staff-phone">Phone</Label><Input id="staff-phone" {...createForm.register("phone")} /><FieldError message={createForm.formState.errors.phone?.message} /></div>
            <div className="space-y-2"><Label htmlFor="staff-role">Role</Label><Select id="staff-role" {...createForm.register("role")}><option value="operator">Operator</option><option value="admin">Admin</option></Select><FieldError message={createForm.formState.errors.role?.message} /></div>
            <div className="space-y-2"><Label htmlFor="staff-branch">Branch (operators only)</Label><Select id="staff-branch" {...createForm.register("branchId")}><option value="">Select branch</option>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</Select><FieldError message={createForm.formState.errors.branchId?.message} /></div>
            <div className="space-y-2"><Label htmlFor="staff-password">Password</Label><Input id="staff-password" type="password" autoComplete="new-password" {...createForm.register("password")} /><FieldError message={createForm.formState.errors.password?.message} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" {...createForm.register("mustChangePassword")} /> Require password change on first login</label>
        </form>
      </Modal>

      <Modal open={!!statusTarget} title="Change account status" description={statusTarget ? `${statusTarget.name} (${statusTarget.email})` : ""} onClose={() => setStatusTarget(null)}
        footer={<><Button variant="outline" onClick={() => setStatusTarget(null)}>Cancel</Button><Button variant="default" disabled={statusMutation.isPending || !statusTarget} onClick={() => statusTarget && statusMutation.mutate({ id: statusTarget.id, status: newStatus })}>{statusMutation.isPending ? "Saving..." : "Save status"}</Button></>}>
        <div className="space-y-2"><Label htmlFor="new-status">Status</Label><Select id="new-status" value={newStatus} onChange={(e) => setNewStatus(e.target.value as UserStatus)}><option value="active">Active</option><option value="suspended">Suspended</option><option value="deactivated">Deactivated</option></Select></div>
        <p className="mt-3 text-sm text-muted-foreground">Suspending or deactivating revokes active sessions and invalidates access tokens.</p>
      </Modal>

      <Modal open={!!branchTarget} title="Assign operator branch" description={branchTarget ? `${branchTarget.name} (${branchTarget.email})` : ""} onClose={() => setBranchTarget(null)}
        footer={<><Button variant="outline" onClick={() => setBranchTarget(null)}>Cancel</Button><Button disabled={branchMutation.isPending || !branchTarget || !newBranch} onClick={() => branchTarget && newBranch && branchMutation.mutate({ id: branchTarget.id, branchId: newBranch })}>{branchMutation.isPending ? "Saving..." : "Assign branch"}</Button></>}>
        <div className="space-y-2"><Label htmlFor="new-branch">Active branch</Label><Select id="new-branch" value={newBranch} onChange={(e) => setNewBranch(e.target.value)}><option value="">Select branch</option>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</Select></div>
        <p className="mt-3 text-sm text-muted-foreground">Reassignment revokes active sessions for the operator and invalidates existing access tokens.</p>
      </Modal>
    </DashboardShell>
  );
}

export default function AdminUsersPage() { return <RoleGuard allow={["admin"]}><UsersPageContent /></RoleGuard>; }