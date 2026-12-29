"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  FolderKanban,
  Inbox,
  Send,
  ShieldCheck,
  Stamp,
} from "lucide-react";
import { api } from "@/lib/api/client";
import type { DailyReportListItem, Project, ProjectActivity, SessionWorkspace } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { MetricStrip } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PermissionGate } from "@/components/authorization/PermissionGate";

interface PendingActions {
  today: string;
  returned: number;
  today_status: Record<string, string>;
  expectation: {pending: number; expected: number; date: string};
  to_submit: number;
  awaiting_verification: number;
  awaiting_approval: number;
  total: number;
}

interface DashboardMe {
  workspace: SessionWorkspace | null;
  destination: string;
  assignment: {
    id: number;
    role: string;
    role_name: string;
    scope_type: string;
    unit: { id: number; name: string; code: string; unit_type: string } | null;
    project?: { id: number; project_code: string; project_name: string } | null;
  } | null;
  permissions: string[];
}

function ReportLink({ row }: { row: DailyReportListItem }) {
  return (
    <td className="px-3 py-2.5 pl-4">
      <Link
        href={`/portal/reports/daily/entry?project=${row.project}&date=${row.reporting_date}`}
        className="font-medium text-primary underline-offset-2 hover:underline"
      >
        {row.project_code}
      </Link>
      <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
      {row.reviewer_remark && <div className="text-xs text-amber-900">Correction: {row.reviewer_remark}</div>}
      {row.constraints && <div className="text-xs text-muted-foreground">Constraint: {row.constraints}</div>}
    </td>
  );
}

function ReportTable({
  rows,
  isLoading,
  emptyTitle,
  emptyDescription,
  columns = 6,
}: {
  rows: DailyReportListItem[] | undefined;
  isLoading: boolean;
  emptyTitle: string;
  emptyDescription?: string;
  columns?: number;
}) {
  return (
    <TableShell className="border-0" maxHeight="320px">
      <DataTable headers={["Project", "Reporting date", "Status", "Entries", "Submitted by", ""]}>
        {isLoading ? (
          <LoadingRows columns={columns} rows={4} />
        ) : !rows || rows.length === 0 ? (
          <tr>
            <td colSpan={columns}>
              <EmptyState title={emptyTitle} description={emptyDescription} />
            </td>
          </tr>
        ) : (
          rows.slice(0, 12).map((row) => (
            <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
              <ReportLink row={row} />
              <TextCell className="num">{formatDate(row.reporting_date)}</TextCell>
              <TextCell>
                <StatusBadge status={row.status} label={row.status_label} />
              </TextCell>
              <NumericCell>{row.entry_count}</NumericCell>
              <TextCell className="text-muted-foreground">{row.submitted_by ?? "—"}</TextCell>
              <td className="px-3 py-2.5 pr-4 text-right">
                <Link
                  href={`/portal/reports/daily/entry?project=${row.project}&date=${row.reporting_date}`}
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                >
                  Open <ArrowRight className="size-3.5" />
                </Link>
              </td>
            </tr>
          ))
        )}
      </DataTable>
    </TableShell>
  );
}

export default function MyWorkspacePage() {
  const { session, can } = useAuth();
  const user = session?.user;

  const { data: me } = useQuery({
    queryKey: ["dashboard-me"],
    queryFn: () => api.get<DashboardMe>("/dashboard/me/"),
  });

  const { data: pending } = useQuery({
    queryKey: ["pending-actions"],
    queryFn: () => api.get<PendingActions>("/dashboard/pending-actions/"),
  });

  const canVerify = can("dpr.verify");
  const canApprove = can("dpr.approve");
  const canSubmit = can("dpr.submit");

  const { data: submittedData, isLoading: submittedLoading } = useQuery({
    queryKey: ["reports", "submitted"],
    queryFn: () =>
      api.get<{ count: number; results: DailyReportListItem[] }>("/reports/daily/", {
        query: { status: "submitted", queue: "review", limit: 12 },
      }),
    enabled: canVerify,
  });

  const { data: reviewedData, isLoading: reviewedLoading } = useQuery({
    queryKey: ["reports", "reviewed"],
    queryFn: () =>
      api.get<{ count: number; results: DailyReportListItem[] }>("/reports/daily/", {
        query: { status: "reviewed", queue: "review", limit: 12 },
      }),
    enabled: canApprove,
  });

  const { data: draftData, isLoading: draftLoading } = useQuery({
    queryKey: ["reports", "drafts"],
    queryFn: () =>
      api.get<{ count: number; results: DailyReportListItem[] }>("/reports/daily/", {
        query: { queue: "drafts", limit: 12 },
      }),
    enabled: canSubmit,
  });

  const personal = can("dashboard.view_personal") || can("dashboard.view_project");
  const projects = useQuery({queryKey: ["workspace-projects"], queryFn: () => api.get<Project[]>("/projects/"), enabled: personal});
  const activities = useQuery({queryKey: ["workspace-activities"], queryFn: () => api.get<ProjectActivity[]>("/activities/", {query:{is_active:1}}), enabled: personal});
  const history = useQuery({queryKey: ["reports", "history", canVerify], enabled: personal,
    queryFn: () => api.get<{ results: DailyReportListItem[] }>("/reports/daily/", {query:{mine:canVerify ? undefined : 1, limit:12}})});
  const today = pending?.today;
  const first = projects.data?.length === 1 ? `?project=${projects.data[0].id}` : "";
  const entry = `/portal/reports/daily/entry${first}`;

  const workspace = me?.workspace ?? session?.workspace;
  const assignment = me?.assignment;

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "My Workspace" }]} />
        }
        title={workspace?.label ?? "My Workspace"}
        actions={
          <span className="flex flex-wrap items-center gap-3">
            {can("excel_import.upload") && (
              <Link
                className="inline-flex items-center gap-2 rounded-[3px] border border-border bg-white px-3 py-2 text-[13px] font-medium hover:bg-muted"
                href="/portal/reports/excel"
              >
                <FileSpreadsheet className="size-4" /> Upload Excel
              </Link>
            )}
            {can("dpr.create") && (
              <Link className="inline-flex items-center gap-2 rounded-[3px] bg-primary px-3 py-2 text-[13px] text-primary-foreground" href={entry}>
                <ClipboardList className="size-4" /> Record Today’s Progress
              </Link>
            )}
          </span>
        }
        subtitle={
          assignment ? (
            <>
              {user?.display_name} · {user?.designation_abbreviation || assignment.role_name}
              {user?.section_name && ` · ${user.section_name}`}
              {user?.admin_manager_name && ` · Reports to ${user.admin_manager_name}`}
              {assignment.unit ? ` · ${assignment.unit.name}` : ""}
              {assignment.project ? ` · ${assignment.project.project_name}` : ""}
              {` · Scope: ${assignment.scope_type.replace(/_/g, " ")}`}
            </>
          ) : (
            "Your personal dashboard for assigned records and pending actions"
          )
        }
      />

      {personal && <Panel className="mb-4" title="Today’s work" description={`${formatDate(today)} · Assigned projects and activity targets`} flush>
        {projects.error || activities.error ? <p role="alert" className="p-3">Could not load assigned work.</p> : null}
        {projects.data?.map(project => <div key={project.id} className="border-b p-4 text-[13px] last:border-0">
          <div className="flex flex-wrap justify-between gap-2">
            <Link href={`/portal/projects/${project.id}`} className="font-semibold text-primary hover:underline">{project.project_code} — {project.project_name}</Link>
            <span>{project.section_name || project.division_name} · Target {formatDate(project.target_date)} · {project.indicative_progress ?? "—"}%</span>
          </div>
          <div className="my-2 flex flex-wrap gap-2 text-xs">
            {activities.data?.filter(a => a.project === project.id).map(a => <Link href={`/portal/projects/${project.id}`} key={a.id} className={`rounded border px-2 py-1 hover:underline ${a.overdue ? "text-destructive" : "text-muted-foreground"}`}>{a.activity_name} · {formatDate(a.target_date)}</Link>)}
          </div>
          Today: {pending?.today_status[project.id] ? <StatusBadge status={pending.today_status[project.id]} /> : "No report recorded"}
          {can("dpr.create") && <Link className="ml-3 text-primary hover:underline" href={`/portal/reports/daily/entry?project=${project.id}`}>Open sheet →</Link>}
        </div>)}
        {projects.data?.length === 0 && <EmptyState title="No projects assigned"/>}
      </Panel>}
      <MetricStrip
        items={[
          {
            label: "My drafts to submit",
            value: String(pending?.to_submit ?? "—"),
            tone: (pending?.to_submit ?? 0) > 0 ? "warning" : "default",
            hint: canSubmit ? "Drafts and corrections" : undefined,
          },
          {
            label: canVerify ? "Awaiting my verification" : "Returned to me",
            value: String(canVerify ? pending?.awaiting_verification ?? "—" : pending?.returned ?? "—"),
            tone: (pending?.awaiting_verification ?? 0) > 0 ? "info" : "default",
            hint: canVerify ? "Submitted reports" : "Recent corrections",
          },
          {
            label: canApprove ? "Awaiting my approval" : "Missing submissions",
            value: String(canApprove ? pending?.awaiting_approval ?? "—" : pending?.expectation.pending ?? "—"),
            tone: (pending?.awaiting_approval ?? 0) > 0 ? "info" : "default",
            hint: canApprove ? "Verified reports" : formatDate(pending?.expectation.date),
          },
          {
            label: "Total pending actions",
            value: String(pending?.total ?? "—"),
            tone: (pending?.total ?? 0) > 0 ? "warning" : "success",
          },
        ]}
        className="mb-4"
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <PermissionGate code="dpr.submit">
          <Panel
            title="My drafts"
            description="Draft and returned reports you can continue editing"
            flush
          >
            <ReportTable
              rows={draftData?.results}
              isLoading={draftLoading}
              emptyTitle="No drafts waiting"
              emptyDescription="New daily progress sheets you start will appear here until they are submitted."
            />
          </Panel>
        </PermissionGate>

        <PermissionGate code="dpr.verify">
          <Panel
            title="Awaiting verification"
            description="Submitted reports in your jurisdiction"
            flush
          >
            <ReportTable
              rows={submittedData?.results}
              isLoading={submittedLoading}
              emptyTitle="Nothing to verify"
              emptyDescription="Submitted reports assigned to your jurisdiction will appear here."
            />
          </Panel>
        </PermissionGate>

        <PermissionGate code="dpr.approve">
          <Panel
            title="Awaiting approval"
            description="Verified reports ready for final approval"
            flush
          >
            <ReportTable
              rows={reviewedData?.results}
              isLoading={reviewedLoading}
              emptyTitle="Nothing to approve"
              emptyDescription="Verified reports awaiting approval will appear here."
            />
          </Panel>
        </PermissionGate>

        <Panel title="Shortcuts" description="Frequent actions for your role">
          <div className="grid gap-2 sm:grid-cols-2">
            <PermissionGate code="dpr.create">
              <Link
                href={entry}
                className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
              >
                <ClipboardList className="size-4 text-primary" strokeWidth={1.75} />
                Record daily progress
              </Link>
            </PermissionGate>
            <PermissionGate code="projects.view">
              <Link
                href="/portal/projects"
                className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
              >
                <FolderKanban className="size-4 text-primary" strokeWidth={1.75} />
                My projects
              </Link>
            </PermissionGate>
            <PermissionGate code="weekly.view">
              <Link
                href="/portal/reports/weekly"
                className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
              >
                <CalendarRange className="size-4 text-primary" strokeWidth={1.75} />
                Weekly reports
              </Link>
            </PermissionGate>
            <PermissionGate code="dpr.verify" fallback={
              can("dpr.submit") ? (
                <Link
                  href="/portal/reports/daily?status=draft"
                  className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
                >
                  <Send className="size-4 text-primary" strokeWidth={1.75} />
                  My report queue
                </Link>
              ) : null
            }>
              <Link
                href="/portal/reports/daily?status=submitted"
                className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
              >
                <ShieldCheck className="size-4 text-primary" strokeWidth={1.75} />
                Verification queue
              </Link>
            </PermissionGate>
            <PermissionGate code="dpr.approve">
              <Link
                href="/portal/reports/daily?status=reviewed"
                className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
              >
                <Stamp className="size-4 text-primary" strokeWidth={1.75} />
                Approval queue
              </Link>
            </PermissionGate>
            <Link
              href="/portal/profile"
              className="flex items-center gap-2.5 rounded-[3px] border border-border bg-white px-3 py-2.5 text-[13px] font-medium hover:border-primary hover:bg-[#f4f8fb]"
            >
              <Inbox className="size-4 text-primary" strokeWidth={1.75} />
              My profile and assignments
            </Link>
          </div>
        </Panel>
      </div>
      {personal && <Panel title="Recent submission history" className="mt-4" flush>
        <ReportTable rows={history.data?.results} isLoading={history.isLoading} emptyTitle={history.error?.message || "No previous reports"} />
      </Panel>}
    </div>
  );
}
