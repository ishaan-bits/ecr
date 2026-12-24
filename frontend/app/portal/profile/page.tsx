"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { SessionInfo } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[#eef1f4] py-2 last:border-0">
      <span className="text-[12px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
        {label}
      </span>
      <span className="text-right text-[13px] text-foreground">{value ?? "—"}</span>
    </div>
  );
}

function humanise(code: string): string {
  return code
    .split(".")
    .map((part) =>
      part
        .split("_")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" "),
    )
    .join(" › ");
}

export default function ProfilePage() {
  const router = useRouter();
  const { session, refresh, can } = useAuth();
  const user = session?.user;
  const assignments = session?.assignments ?? [];
  const activeId = session?.active_assignment_id ?? null;

  const [switchError, setSwitchError] = React.useState<string | null>(null);

  const switchMutation = useMutation({
    mutationFn: (assignmentId: number) =>
      api.post<SessionInfo>("/auth/switch-assignment/", { assignment_id: assignmentId }),
    onSuccess: async (payload) => {
      setSwitchError(null);
      await refresh();
      router.replace(payload.default_destination ?? "/portal/dashboard");
    },
    onError: (err) => {
      setSwitchError(err instanceof ApiError ? err.detail : "Could not switch assignment.");
    },
  });

  const permissionLabels = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const item of session?.permission_catalog ?? []) map.set(item.code, item.label);
    for (const code of session?.permissions ?? []) if (!map.has(code)) map.set(code, humanise(code));
    return map;
  }, [session]);

  if (!session?.authenticated || !user) {
    return null;
  }

  const activeAssignment = assignments.find((a) => a.id === activeId) ?? assignments[0];
  const canSwitch = assignments.filter((a) => a.is_active).length > 1;

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "My Profile" }]} />
        }
        title="My Profile"
        subtitle={
          <>
            {session.role_label}
            {session.workspace?.label ? ` · ${session.workspace.label}` : ""}
          </>
        }
        actions={
          <button
            type="button"
            onClick={() => router.push("/portal/profile/change-password")}
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
          >
            <KeyRound className="size-3.5" /> Change password
          </button>
        }
      />

      {switchError ? (
        <div className="mb-4 rounded-[4px] border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-[12.5px] text-destructive">
          {switchError}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Account" description="Your registered employee record">
          <div>
            <Row
              label="Name"
              value={
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <UserRound className="size-3.5 text-muted-foreground" />
                  {user.display_name}
                </span>
              }
            />
            <Row label="Username" value={<span className="font-mono text-[12.5px]">{user.username ?? "—"}</span>} />
            <Row label="Employee code" value={<span className="font-mono text-[12.5px]">{user.employee_code || "—"}</span>} />
            <Row
              label="Designation"
              value={user.designation_name ?? (user.designation != null ? String(user.designation) : "—")}
            />
            <Row
              label="Unit"
              value={
                user.unit_name
                  ? `${user.unit_name}${user.unit_code ? ` (${user.unit_code})` : ""}`
                  : "—"
              }
            />
            <Row label="Admin manager" value={user.admin_manager_name ?? "—"} />
            <Row label="Department" value="Signal & Telecommunication" />
            <Row label="Division" value={user.division?.name} />
            <Row label="Section" value={user.section_name} />
            <Row label="Account" value={user.is_active ? "Active" : "Inactive"} />
            <Row label="Project responsibilities" value={user.project_assignments?.map(p => `${p.project__project_code} · ${p.responsibility}`).join(", ") || "—"} />
            <Row label="Functional manager" value={user.functional_manager_name ?? "—"} />
            <Row
              label="Session expires"
              value={
                session.session_expires_at
                  ? new Date(session.session_expires_at).toLocaleString()
                  : "End of session"
              }
            />
          </div>
        </Panel>

        <Panel
          title="Current assignment"
          description={
            canSwitch
              ? "Switch between your active assignments below"
              : "The role and scope driving your workspace right now"
          }
        >
          {activeAssignment ? (
            <div>
              <Row
                label="Role"
                value={
                  <StatusBadge
                    status={activeAssignment.role_code}
                    label={activeAssignment.role_label}
                  />
                }
              />
              <Row label="Scope" value={activeAssignment.scope_label} />
              <Row
                label="Unit"
                value={
                  activeAssignment.unit
                    ? `${activeAssignment.unit.name} (${activeAssignment.unit.unit_type})`
                    : "—"
                }
              />
              <Row
                label="Project"
                value={
                  activeAssignment.project
                    ? `${activeAssignment.project.project_code} — ${activeAssignment.project.project_name}`
                    : "—"
                }
              />
              <Row
                label="Period"
                value={
                  activeAssignment.start_date || activeAssignment.end_date
                    ? `${activeAssignment.start_date ? formatDate(activeAssignment.start_date) : "—"} → ${
                        activeAssignment.end_date ? formatDate(activeAssignment.end_date) : "Present"
                      }`
                    : "Ongoing"
                }
              />
              <Row label="Workspace" value={session.workspace?.label ?? "—"} />
            </div>
          ) : (
            <EmptyState
              title="No active assignment"
              description="Your account has no active role assignment yet. Contact an administrator."
            />
          )}
        </Panel>
      </div>

      {assignments.length > 0 ? (
        <Panel
          className="mt-4"
          title={<span id="assignments">My assignments</span>}
          description="All active role assignments on your account"
          flush
        >
          <TableShell>
            <DataTable
              headers={["Role", "Scope", "Unit", "Project", "Period", "Status", ""]}
              minWidth={900}
            >
              {assignments.map((assignment) => (
                <tr
                  key={assignment.id}
                  className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]"
                >
                  <td className="px-3 py-2.5 pl-4">
                    <div className="font-medium">{assignment.role_label}</div>
                    <div className="font-mono text-[11.5px] text-muted-foreground">
                      {assignment.role_code}
                    </div>
                  </td>
                  <TextCell className="text-muted-foreground">{assignment.scope_label}</TextCell>
                  <TextCell className="text-muted-foreground">
                    {assignment.unit ? assignment.unit.name : "—"}
                  </TextCell>
                  <TextCell className="text-muted-foreground">
                    {assignment.project ? assignment.project.project_name : "—"}
                  </TextCell>
                  <TextCell className="num">
                    {assignment.start_date ? formatDate(assignment.start_date) : "—"} →{" "}
                    {assignment.end_date ? formatDate(assignment.end_date) : "Present"}
                  </TextCell>
                  <TextCell>
                    {assignment.id === activeId ? (
                      <StatusBadge status="active" label="Active" />
                    ) : assignment.is_active ? (
                      <StatusBadge status="draft" label="Available" />
                    ) : (
                      <StatusBadge status="inactive" label="Inactive" />
                    )}
                  </TextCell>
                  <td className="px-3 py-2.5 pr-4 text-right">
                    {assignment.is_active && assignment.id !== activeId ? (
                      <button
                        type="button"
                        disabled={switchMutation.isPending}
                        onClick={() => switchMutation.mutate(assignment.id)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-border bg-white px-2.5 text-[12px] font-medium hover:border-primary hover:text-primary disabled:opacity-50"
                      >
                        <RefreshCw className={`size-3 ${switchMutation.isPending ? "animate-spin" : ""}`} />
                        Switch
                      </button>
                    ) : assignment.id === activeId ? (
                      <span className="text-[12px] text-muted-foreground">In use</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </DataTable>
          </TableShell>
        </Panel>
      ) : null}

      <Panel
        className="mt-4"
        title="My permissions"
        description={
          can("permissions.manage")
            ? "Effective permissions for your active assignment"
            : "Effective permissions for your active assignment (contact an administrator to change them)"
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {(session.permissions ?? []).map((code) => (
            <span
              key={code}
              className="inline-flex items-center gap-1 rounded-[3px] border border-border bg-[#f7f9fb] px-2 py-0.5 text-[12px]"
              title={code}
            >
              <ShieldCheck className="size-3 text-primary" strokeWidth={1.75} />
              {permissionLabels.get(code) ?? humanise(code)}
            </span>
          ))}
          {(session.permissions ?? []).length === 0 ? (
            <span className="text-[13px] text-muted-foreground">
              No permissions are active on your current assignment.
            </span>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
