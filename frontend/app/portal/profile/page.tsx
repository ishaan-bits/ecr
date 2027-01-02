"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown, KeyRound, LogOut, RefreshCw } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { SessionInfo } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { Button } from "@/components/ui/button";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[#eef1f4] py-2 last:border-0">
      <span className="text-[12.5px] font-medium text-[#495869]">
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

function DefinitionItem({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[12.5px] leading-5 text-muted-foreground">{label}</dt>
      <dd
        className={
          mono
            ? "mt-0.5 truncate font-mono text-[13.5px] leading-5 text-foreground"
            : "mt-0.5 text-[13.5px] leading-5 text-foreground"
        }
      >
        {value ?? "—"}
      </dd>
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const { session, refresh, logout, can } = useAuth();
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

  const initials = (user.display_name || "?")
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^A-Za-z0-9]/g, ""))
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  const designation =
    user.designation_name ?? (user.designation != null ? String(user.designation) : "—");
  const unitLine = [
    user.unit_name ? `${user.unit_name}${user.unit_code ? ` (${user.unit_code})` : ""}` : null,
    user.division?.name ?? null,
  ]
    .filter(Boolean)
    .join(" · ");

  const permissions = session.permissions ?? [];

  return (
    <div>
      <PageHeader
        title="My profile"
        subtitle={
          <>
            {session.role_label}
            {session.workspace?.label ? ` · ${session.workspace.label}` : ""}
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/portal/profile/change-password")}
            >
              <KeyRound className="size-3.5" /> Change password
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void logout()}>
              <LogOut className="size-3.5" /> Sign out
            </Button>
          </>
        }
      />

      {switchError ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-[#f4cdc9] bg-[#fdeff0] px-3.5 py-2.5 text-[12.5px] text-[#c43d43]"
        >
          {switchError}
        </div>
      ) : null}

      <Panel title="Account" description="Your registered employee record">
        <div className="flex items-start gap-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-[18px] font-semibold text-primary"
          >
            {initials}
          </span>
          <div className="min-w-0">
            <p className="text-[17px] font-semibold leading-6 text-foreground">
              {user.display_name}
            </p>
            <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
              {designation}
              {user.employee_code ? (
                <>
                  {" · "}
                  <span className="font-mono">{user.employee_code}</span>
                </>
              ) : null}
            </p>
            {unitLine ? (
              <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{unitLine}</p>
            ) : null}
          </div>
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <DefinitionItem
            label="Username"
            value={user.username || "—"}
            mono
          />
          <DefinitionItem label="Email" value={user.email || "—"} mono />
          <DefinitionItem
            label="Account status"
            value={
              <StatusBadge
                status={user.is_active ? "active" : "inactive"}
                label={user.is_active ? "Active" : "Inactive"}
              />
            }
          />
          <DefinitionItem
            label="Session expires"
            value={
              session.session_expires_at
                ? new Date(session.session_expires_at).toLocaleString()
                : "End of session"
            }
          />
          <DefinitionItem label="Department" value="Signal & Telecommunication" />
          <DefinitionItem label="Section" value={user.section_name ?? "—"} />
          <DefinitionItem label="Admin manager" value={user.admin_manager_name ?? "—"} />
          <DefinitionItem label="Functional manager" value={user.functional_manager_name ?? "—"} />
          <DefinitionItem
            label="Project responsibilities"
            value={
              user.project_assignments
                ?.map((p) => `${p.project__project_code} · ${p.responsibility}`)
                .join(", ") || "—"
            }
          />
        </dl>
      </Panel>

      <Panel
        className="mt-4"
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
                  className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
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
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={switchMutation.isPending}
                        onClick={() => switchMutation.mutate(assignment.id)}
                      >
                        <RefreshCw className={`size-3 ${switchMutation.isPending ? "animate-spin" : ""}`} />
                        Switch
                      </Button>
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

      <details className="group mt-4 rounded-lg bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-[15px] font-semibold leading-6 text-foreground [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            Permissions
            <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">
              {can("permissions.manage")
                ? "Effective permissions for your active assignment"
                : "Effective permissions for your active assignment (contact an administrator to change them)"}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180"
          />
        </summary>
        <div className="px-5 pb-5">
          {permissions.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {permissions.map((code) => (
                <span
                  key={code}
                  className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-[12px] text-[#495869]"
                  title={permissionLabels.get(code) ?? humanise(code)}
                >
                  {code}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-muted-foreground">
              No permissions are active on your current assignment.
            </p>
          )}
        </div>
      </details>
    </div>
  );
}
