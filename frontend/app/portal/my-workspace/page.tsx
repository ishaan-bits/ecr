"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, FileSpreadsheet } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DailyReportListItem, Project, ProjectActivity, SessionWorkspace } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { MetricStrip, ProgressBar } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PermissionGate } from "@/components/authorization/PermissionGate";
import { buttonVariants } from "@/components/ui/button";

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

function reportAction(status: string | undefined, href: string) {
  const label = !status
    ? "Start report"
    : status === "draft"
      ? "Continue draft"
      : status === "returned"
        ? "Correct report"
        : "View report";
  return (
    <Link
      href={href}
      className="font-medium text-primary underline-offset-2 hover:underline"
    >
      {label}
    </Link>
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

  const subtitle = assignment ? (
    <>
      {(user?.designation_abbreviation || assignment.role_name) &&
        `${user?.designation_abbreviation || assignment.role_name}`}
      {user?.section_name ? ` · ${user.section_name}` : ""}
      {assignment.unit ? ` · ${assignment.unit.name}` : ""}
      {assignment.project ? ` · ${assignment.project.project_name}` : ""}
    </>
  ) : (
    workspace?.label ?? "Your personal dashboard for assigned records and pending actions"
  );

  return (
    <div>
      <PageHeader
        title="My workspace"
        subtitle={subtitle}
        actions={
          <>
            {can("excel_import.upload") && (
              <Link
                href="/portal/reports/excel"
                className={buttonVariants({ variant: "outline" })}
              >
                <FileSpreadsheet className="size-4" /> Upload Excel sheet
              </Link>
            )}
            {can("dpr.create") && (
              <Link href={entry} className={buttonVariants({ variant: "default" })}>
                <ClipboardList className="size-4" /> Record daily progress
              </Link>
            )}
          </>
        }
      />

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
            tone: (canVerify ? pending?.awaiting_verification ?? 0 : pending?.returned ?? 0) > 0 ? "info" : "default",
            hint: canVerify ? "Submitted reports" : "Recent corrections",
          },
          {
            label: canApprove ? "Awaiting my approval" : "Missing submissions",
            value: String(canApprove ? pending?.awaiting_approval ?? "—" : pending?.expectation.pending ?? "—"),
            tone: (canApprove ? pending?.awaiting_approval ?? 0 : pending?.expectation.pending ?? 0) > 0 ? "warning" : "default",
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

      {personal && (
        <Panel
          className="mb-4"
          title="Today's reporting"
          description={today ? `${formatDate(today)} · assigned projects` : "Assigned projects"}
          flush
        >
          {projects.error || activities.error ? (
            <p role="alert" className="p-4 text-[13px] text-critical">
              Could not load assigned work. Please try again.
            </p>
          ) : projects.isLoading ? (
            <div className="p-1">
              <table className="w-full">
                <tbody>
                  <LoadingRows columns={4} rows={3} />
                </tbody>
              </table>
            </div>
          ) : projects.data && projects.data.length > 0 ? (
            <TableShell className="border-0">
              <DataTable headers={["Project", "Reporting date", "Status", "Action"]}>
                {projects.data.map((project) => {
                  const status = pending?.today_status?.[String(project.id)];
                  const detailHref = `/portal/reports/daily/entry?project=${project.id}${today ? `&date=${today}` : ""}`;
                  return (
                    <tr
                      key={project.id}
                      className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                    >
                      <td className="py-2.5 pl-4 pr-3">
                        <Link
                          href={`/portal/projects/${project.id}`}
                          className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                        >
                          {project.project_name}
                        </Link>
                        <div className="num text-[11.5px] text-muted-foreground">
                          {project.project_code}
                          {project.section_name ? ` · ${project.section_name}` : ""}
                        </div>
                      </td>
                      <TextCell className="num text-muted-foreground">{formatDate(today)}</TextCell>
                      <TextCell>
                        {status ? (
                          <StatusBadge status={status} />
                        ) : (
                          <span className="text-[12.5px] text-muted-foreground">No report yet</span>
                        )}
                      </TextCell>
                      <TextCell>
                        {can("dpr.create") ? reportAction(status, detailHref) : (
                          <Link
                            href={detailHref}
                            className="font-medium text-primary underline-offset-2 hover:underline"
                          >
                            View report
                          </Link>
                        )}
                      </TextCell>
                    </tr>
                  );
                })}
              </DataTable>
            </TableShell>
          ) : (
            <EmptyState
              title="No projects assigned"
              description="Your assigned projects will appear here once they are allocated."
            />
          )}
        </Panel>
      )}

      {personal && (
        <Panel className="mb-4" title="My projects" description="Assigned work with current progress" flush>
          {projects.isLoading ? (
            <div className="p-1">
              <table className="w-full">
                <tbody>
                  <LoadingRows columns={5} rows={3} />
                </tbody>
              </table>
            </div>
          ) : projects.data && projects.data.length > 0 ? (
            <TableShell className="border-0">
              <DataTable headers={["Project", "Location", "Progress", "Target date", "Status"]}>
                {projects.data.map((project) => (
                  <tr
                    key={project.id}
                    className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                  >
                    <td className="py-2.5 pl-4 pr-3">
                      <Link
                        href={`/portal/projects/${project.id}`}
                        className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                      >
                        {project.project_name}
                      </Link>
                      <div className="num text-[11.5px] text-muted-foreground">
                        {project.project_code}
                      </div>
                    </td>
                    <TextCell className="text-muted-foreground">
                      {project.section_name || project.division_name}
                    </TextCell>
                    <td className="w-40 px-3 py-2.5">
                      <ProgressBar value={project.indicative_progress} showLabel />
                    </td>
                    <TextCell className="num text-muted-foreground">
                      {formatDate(project.target_date)}
                    </TextCell>
                    <TextCell>
                      <StatusBadge status={project.status} label={project.status_label} />
                    </TextCell>
                  </tr>
                ))}
              </DataTable>
            </TableShell>
          ) : (
            <EmptyState title="No projects assigned" />
          )}
        </Panel>
      )}

      <div className="mb-4 flex flex-wrap gap-4 [&>*]:min-w-[360px] [&>*]:flex-1">
        <PermissionGate code="dpr.submit">
          <Panel
            title="Pending actions"
            description="Draft and returned reports you can continue editing"
            flush
          >
            <QueueTable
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
            <QueueTable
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
            <QueueTable
              rows={reviewedData?.results}
              isLoading={reviewedLoading}
              emptyTitle="Nothing to approve"
              emptyDescription="Verified reports awaiting approval will appear here."
            />
          </Panel>
        </PermissionGate>
      </div>

      <Panel title="Recent submissions" flush className="mb-4">
        {history.isLoading ? (
          <div className="p-1">
            <table className="w-full">
              <tbody>
                <LoadingRows columns={4} rows={4} />
              </tbody>
            </table>
          </div>
        ) : history.data && history.data.results.length > 0 ? (
          <TableShell className="border-0">
            <DataTable headers={["Reporting date", "Project", "Updated", "Status"]}>
              {history.data.results.slice(0, 12).map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                >
                  <TextCell className="num pl-4">{formatDate(row.reporting_date)}</TextCell>
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/portal/reports/daily/entry?project=${row.project}&date=${row.reporting_date}`}
                      className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                    >
                      {row.project_code}
                    </Link>
                    <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                    {row.reviewer_remark ? (
                      <div className="text-[12px] text-[#996515]">
                        Correction: {row.reviewer_remark}
                      </div>
                    ) : null}
                  </td>
                  <TextCell className="text-muted-foreground num">
                    {formatDateTime(row.updated_at)}
                  </TextCell>
                  <TextCell>
                    <StatusBadge status={row.status} label={row.status_label} />
                  </TextCell>
                </tr>
              ))}
            </DataTable>
          </TableShell>
        ) : (
          <EmptyState
            title={history.error ? "Unable to load submission history" : "No previous reports"}
            description={
              history.error
                ? "Please try again."
                : "Reports you submit will appear here with their current status."
            }
          />
        )}
      </Panel>
    </div>
  );
}

function QueueTable({
  rows,
  isLoading,
  emptyTitle,
  emptyDescription,
}: {
  rows: DailyReportListItem[] | undefined;
  isLoading: boolean;
  emptyTitle: string;
  emptyDescription?: string;
}) {
  return (
    <TableShell className="border-0" maxHeight="320px">
      <DataTable headers={["Project", "Reporting date", "Status", "Entries"]}>
        {isLoading ? (
          <LoadingRows columns={4} rows={4} />
        ) : !rows || rows.length === 0 ? (
          <tr>
            <td colSpan={4}>
              <EmptyState title={emptyTitle} description={emptyDescription} />
            </td>
          </tr>
        ) : (
          rows.slice(0, 12).map((row) => (
            <tr
              key={row.id}
              className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
            >
              <td className="py-2.5 pl-4 pr-3">
                <Link
                  href={`/portal/reports/daily/entry?project=${row.project}&date=${row.reporting_date}`}
                  className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                >
                  {row.project_code}
                </Link>
                <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
              </td>
              <TextCell className="num">{formatDate(row.reporting_date)}</TextCell>
              <TextCell>
                <StatusBadge status={row.status} label={row.status_label} />
              </TextCell>
              <NumericCell>{row.entry_count}</NumericCell>
            </tr>
          ))
        )}
      </DataTable>
    </TableShell>
  );
}
