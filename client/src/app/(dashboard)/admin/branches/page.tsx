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
import { branchSchema, type BranchFormValues } from "@/schemas/auth";
import { ApiClientError } from "@/lib/api-client";
import * as branchesService from "@/services/branches.service";
import type { Branch } from "@/types/api";

function errMessage(e: unknown, fallback: string) { return e instanceof ApiClientError ? e.message : fallback; }

function BranchesPageContent() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [district, setDistrict] = useState("");
  const [isActive, setIsActive] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [statusTarget, setStatusTarget] = useState<Branch | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const query = useMemo(() => ({ page, limit: 20, ...(search ? { search } : {}), ...(district ? { district } : {}), ...(isActive !== "" ? { isActive: isActive === "true" } : {}) }), [page, search, district, isActive]);
  const branchesQuery = useQuery({ queryKey: ["admin-branches", query], queryFn: () => branchesService.listBranches(query) });
  const form = useForm<BranchFormValues>({ resolver: zodFormResolver<BranchFormValues>(branchSchema), defaultValues: { name: "", code: "", address: "", district: "", area: "", phone: "", isActive: true } });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin-branches"] });

  const saveMutation = useMutation({
    mutationFn: (values: BranchFormValues) => {
      const body = {
        name: values.name, code: values.code, address: values.address,
        ...(values.district?.trim() ? { district: values.district.trim() } : {}),
        ...(values.area?.trim() ? { area: values.area.trim() } : {}),
        ...(values.phone?.trim() ? { phone: values.phone.trim() } : {}),
      };
      return editing ? branchesService.updateBranch(editing.id, body) : branchesService.createBranch({ ...body, isActive: values.isActive });
    },
    onSuccess: () => { setFormOpen(false); setEditing(null); form.reset(); setActionError(null); setActionSuccess("Branch saved."); invalidate(); },
    onError: (e) => setActionError(errMessage(e, "Could not save branch.")),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => branchesService.updateBranchStatus(id, isActive),
    onSuccess: () => { setStatusTarget(null); setActionError(null); setActionSuccess("Branch status updated."); invalidate(); },
    onError: (e) => setActionError(errMessage(e, "Could not update branch status.")),
  });

  const openCreate = () => { setEditing(null); setActionError(null); setActionSuccess(null); form.reset({ name: "", code: "", address: "", district: "", area: "", phone: "", isActive: true }); setFormOpen(true); };
  const openEdit = (b: Branch) => { setEditing(b); setActionError(null); setActionSuccess(null); form.reset({ name: b.name, code: b.code, address: b.address, district: b.district ?? "", area: b.area ?? "", phone: b.phone ?? "", isActive: b.isActive }); setFormOpen(true); };

  const data = branchesQuery.data;

  return (
    <DashboardShell title="Branches" description="Create and maintain branches for operator assignment.">
      {actionError && <Alert variant="error" title="Action failed" message={actionError} />}
      {actionSuccess && <Alert variant="success" message={actionSuccess} />}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle>Branch directory</CardTitle><CardDescription>Admin-only branch management.</CardDescription></div>
          <Button onClick={openCreate}>Create branch</Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2"><Label htmlFor="branch-search">Search</Label><Input id="branch-search" placeholder="Name, code, district" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
            <div className="space-y-2"><Label htmlFor="branch-district">District</Label><Input id="branch-district" value={district} onChange={(e) => { setDistrict(e.target.value); setPage(1); }} /></div>
            <div className="space-y-2"><Label htmlFor="branch-status">Status</Label><Select id="branch-status" value={isActive} onChange={(e) => { setIsActive(e.target.value); setPage(1); }}><option value="">All</option><option value="true">Active</option><option value="false">Inactive</option></Select></div>
            <div className="flex items-end"><Button variant="outline" onClick={() => { setSearch(""); setDistrict(""); setIsActive(""); setPage(1); }}>Reset</Button></div>
          </div>

          {branchesQuery.isLoading ? (
            <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
          ) : branchesQuery.isError ? (
            <Alert variant="error" title="Unable to load branches" message={errMessage(branchesQuery.error, "Please try again.")} />
          ) : !data?.items.length ? (
            <EmptyState title="No branches found" description="Create a branch to get started." />
          ) : (
            <Table>
              <THead><TR><TH>Name</TH><TH>Code</TH><TH>District / Area</TH><TH>Status</TH><TH className="text-right">Actions</TH></TR></THead>
              <TBody>
                {data.items.map((b) => (
                  <TR key={b.id}>
                    <TD className="font-medium text-foreground">{b.name}</TD>
                    <TD className="font-mono text-muted-foreground">{b.code}</TD>
                    <TD className="text-muted-foreground">{[b.district, b.area].filter(Boolean).join(" / ") || "—"}</TD>
                    <TD><Badge variant={b.isActive ? "success" : "danger"}>{b.isActive ? "Active" : "Inactive"}</Badge></TD>
                    <TD><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" size="sm" onClick={() => openEdit(b)}>Edit</Button><Button variant="outline" size="sm" onClick={() => { setStatusTarget(b); setActionError(null); }}>{b.isActive ? "Deactivate" : "Activate"}</Button></div></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          {data && (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-sm text-muted-foreground">Page {data.meta.page} of {data.meta.totalPages ?? data.meta.pages ?? 1} · {data.meta.total} branches</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={page >= (data.meta.totalPages ?? data.meta.pages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={formOpen} title={editing ? "Edit branch" : "Create branch"} description={editing ? `Update ${editing.name}` : "Add a new branch."} onClose={() => setFormOpen(false)}
        footer={<><Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button><Button type="submit" form="branch-form" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Saving..." : "Save branch"}</Button></>}>
        <form id="branch-form" className="space-y-4" onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="b-name">Name</Label><Input id="b-name" {...form.register("name")} /><FieldError message={form.formState.errors.name?.message} /></div>
            <div className="space-y-2"><Label htmlFor="b-code">Code</Label><Input id="b-code" {...form.register("code")} /><FieldError message={form.formState.errors.code?.message} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="b-address">Address</Label><Input id="b-address" {...form.register("address")} /><FieldError message={form.formState.errors.address?.message} /></div>
            <div className="space-y-2"><Label htmlFor="b-district">District</Label><Input id="b-district" {...form.register("district")} /><FieldError message={form.formState.errors.district?.message} /></div>
            <div className="space-y-2"><Label htmlFor="b-area">Area</Label><Input id="b-area" {...form.register("area")} /><FieldError message={form.formState.errors.area?.message} /></div>
            <div className="space-y-2"><Label htmlFor="b-phone">Phone</Label><Input id="b-phone" {...form.register("phone")} /><FieldError message={form.formState.errors.phone?.message} /></div>
            {!editing && <div className="space-y-2"><Label htmlFor="b-active">Initial status</Label><Select id="b-active" {...form.register("isActive", { setValueAs: (value) => value === "true" })}><option value="true">Active</option><option value="false">Inactive</option></Select></div>}
          </div>
        </form>
      </Modal>

      <Modal open={!!statusTarget} title={statusTarget?.isActive ? "Deactivate branch" : "Activate branch"} description={statusTarget ? `${statusTarget.name} (${statusTarget.code})` : ""} onClose={() => setStatusTarget(null)}
        footer={<><Button variant="outline" onClick={() => setStatusTarget(null)}>Cancel</Button><Button disabled={statusMutation.isPending || !statusTarget} onClick={() => statusTarget && statusMutation.mutate({ id: statusTarget.id, isActive: !statusTarget.isActive })}>{statusMutation.isPending ? "Saving..." : "Confirm"}</Button></>}>
        <p className="text-sm text-muted-foreground">{statusTarget?.isActive ? "Operators assigned to an inactive branch cannot sign in or refresh sessions." : "This branch will become available for operator assignment and login."}</p>
      </Modal>
    </DashboardShell>
  );
}

export default function AdminBranchesPage() { return <RoleGuard allow={["admin"]}><BranchesPageContent /></RoleGuard>; }