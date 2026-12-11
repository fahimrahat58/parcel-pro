"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RoleGuard } from "@/components/auth/guards";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api-client";
import * as auditService from "@/services/audit-logs.service";
import type { AuditLog } from "@/types/api";
import { formatDate } from "@/components/parcels/parcel-ui";

function err(e: unknown) { return e instanceof ApiClientError ? e.message : "Unable to load audit logs."; }

function AuditLogs() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [actorUserId, setActorUserId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const query = useMemo(() => ({ page, limit: 20, ...(action ? { action } : {}), ...(entityType ? { entityType } : {}), ...(actorUserId ? { actorUserId } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}), sortOrder: "desc" as const }), [page, action, entityType, actorUserId, from, to]);
  const q = useQuery({ queryKey: ["audit-logs", query], queryFn: () => auditService.listAuditLogs(query) });
  const detail = useQuery({ queryKey: ["audit-log", selected?.id], queryFn: () => auditService.getAuditLog(selected!.id), enabled: !!selected?.id });
  const data = q.data;

  return (
    <DashboardShell title="Audit Logs" description="Admin-only immutable record of sensitive actions.">
      <Card>
        <CardHeader><CardTitle>Filters</CardTitle><CardDescription>Filter by action, entity, actor, or date range.</CardDescription></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="action">Action</Label><Input id="action" value={action} onChange={(e)=>{setAction(e.target.value); setPage(1);}} placeholder="e.g. payment.verified" /></div>
          <div className="space-y-2"><Label htmlFor="entityType">Entity type</Label><Select id="entityType" value={entityType} onChange={(e)=>{setEntityType(e.target.value); setPage(1);}}><option value="">All</option><option value="user">user</option><option value="auth_session">auth_session</option><option value="auth">auth</option><option value="password_reset">password_reset</option><option value="branch">branch</option><option value="parcel">parcel</option><option value="payment">payment</option></Select></div>
          <div className="space-y-2"><Label htmlFor="actor">Actor user ID</Label><Input id="actor" value={actorUserId} onChange={(e)=>{setActorUserId(e.target.value); setPage(1);}} placeholder="ObjectId" /></div>
          <div className="space-y-2"><Label htmlFor="from">From</Label><Input id="from" type="date" value={from} onChange={(e)=>{setFrom(e.target.value); setPage(1);}} /></div>
          <div className="space-y-2"><Label htmlFor="to">To</Label><Input id="to" type="date" value={to} onChange={(e)=>{setTo(e.target.value); setPage(1);}} /></div>
          <div className="flex items-end"><Button variant="outline" onClick={()=>{setAction(""); setEntityType(""); setActorUserId(""); setFrom(""); setTo(""); setPage(1);}}>Reset</Button></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Audit events</CardTitle><CardDescription>Newest first. Records are append-only.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {q.isLoading ? <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
            : q.isError ? <Alert variant="error" title="Could not load audit logs" message={err(q.error)} />
            : !data?.items.length ? <EmptyState title="No audit logs found" description="Matching audit records will appear here." />
            : (
              <Table>
                <THead><TR><TH>Time</TH><TH>Action</TH><TH>Entity</TH><TH>Actor</TH><TH>Summary</TH><TH className="text-right">Detail</TH></TR></THead>
                <TBody>{data.items.map((l)=>(<TR key={l.id}><TD className="text-muted-foreground whitespace-nowrap">{formatDate(l.createdAt)}</TD><TD className="font-medium text-foreground">{l.action}</TD><TD className="text-muted-foreground">{l.entityType}:{l.entityId.slice(-8)}</TD><TD className="text-muted-foreground">{l.actorRole ?? "system"}{l.actorUserId ? ` (${l.actorUserId.slice(-6)})` : ""}</TD><TD className="text-muted-foreground max-w-[24rem] truncate">{l.summary}</TD><TD className="text-right"><Button size="sm" variant="outline" onClick={()=>setSelected(l)}>View</Button></TD></TR>))}</TBody>
              </Table>
            )}
          {data && <div className="flex items-center justify-between gap-3 border-t border-border pt-4"><p className="text-sm text-muted-foreground">Page {data.meta.page} of {data.meta.totalPages ?? 1} ? {data.meta.total} records</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button variant="outline" size="sm" disabled={page>=(data.meta.totalPages ?? 1)} onClick={()=>setPage(p=>p+1)}>Next</Button></div></div>}
        </CardContent>
      </Card>

      <Modal open={!!selected} title="Audit log detail" description={selected ? selected.action : ""} onClose={()=>setSelected(null)}>
        {detail.isLoading ? <Skeleton className="h-24 w-full" /> : detail.isError ? <Alert variant="error" title="Could not load detail" message={err(detail.error)} /> : detail.data ? (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2"><div><p className="text-muted-foreground">Action</p><p className="font-medium text-foreground break-all">{detail.data.action}</p></div><div><p className="text-muted-foreground">Time</p><p className="text-foreground">{formatDate(detail.data.createdAt)}</p></div><div><p className="text-muted-foreground">Entity</p><p className="text-foreground break-all">{detail.data.entityType} / {detail.data.entityId}</p></div><div><p className="text-muted-foreground">Actor</p><p className="text-foreground break-all">{detail.data.actorRole ?? "system"} {detail.data.actorUserId ?? ""}</p></div></div>
            <div><p className="text-muted-foreground">Summary</p><p className="text-foreground">{detail.data.summary}</p></div>
            <div><p className="text-muted-foreground">Metadata (sanitized)</p><pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs text-foreground">{JSON.stringify(detail.data.metadata ?? {}, null, 2)}</pre></div>
          </div>
        ) : null}
      </Modal>
    </DashboardShell>
  );
}

export default function AdminAuditLogsPage() { return <RoleGuard allow={["admin"]}><AuditLogs /></RoleGuard>; }
