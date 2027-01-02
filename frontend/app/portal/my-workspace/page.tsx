"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, FileSpreadsheet } from "lucide-react";
import { api } from "@/lib/api/client";
import type { Project, ProjectActivity, SessionWorkspace } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { formatDate, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { buttonVariants } from "@/components/ui/button";
import { StatBoxes, type StatItem } from "@/components/shared/StatBox";

interface PendingActions {
  today: string;
  returned: number;
  today_status: Record<string, string>;
  expectation: { expected: number; submitted: number; pending: number; date: string };
  to_submit: number;
  awaiting_verification: number;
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
  const canSubmit = can("dpr.submit");
  const isSse = session?.role === "sse";




  const personal = can("dashboard.view_personal") || can("dashboard.view_project");
  const projects = useQuery({queryKey: ["workspace-projects"], queryFn: () => api.get<Project[]>("/projects/"), enabled: personal});
  const activities = useQuery({queryKey: ["workspace-activities"], queryFn: () => api.get<ProjectActivity[]>("/activities/", {query:{is_active:1}}), enabled: personal});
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

  const todayStatuses = Object.values(pending?.today_status ?? {});
  const doneToday = todayStatuses.filter(
    (value) => value === "submitted" || value === "reviewed" || value === "approved",
  ).length;
  const expectation = pending?.expectation;
  const returnedCount = pending?.returned ?? 0;
  const statItems: StatItem[] = [];
  if (isSse) {
    statItems.push(
      {
        label: "Done today",
        value: formatNumber(doneToday),
        tone: doneToday > 0 ? "success" : "neutral",
        hint: "reports filed",
        href: "/portal/reports?tab=all",
      },
      {
        label: "To submit",
        value: formatNumber(pending?.to_submit ?? 0),
        tone: (pending?.to_submit ?? 0) > 0 ? "warning" : "neutral",
        hint: "drafts and corrections",
        href: "/portal/reports?tab=drafts",
      },
      {
        label: "Returned",
        value: formatNumber(returnedCount),
        tone: returnedCount > 0 ? "warning" : "neutral",
        hint: "require correction",
        href: "/portal/reports?tab=returned",
      },
      {
        label: "Missing today",
        value: expectation ? formatNumber(expectation.pending) : "—",
        tone: (expectation?.pending ?? 0) > 0 ? "critical" : "success",
        hint: expectation ? `of ${expectation.expected} expected` : undefined,
        href: "/portal/reports?tab=all",
      },
    );
  } else {
    if (!personal) {
      statItems.push({
        label: "Reports expected today",
        value: expectation ? formatNumber(expectation.expected) : "—",
        hint: expectation ? formatDate(expectation.date) : undefined,
        href: "/portal/reports/daily",
      });
    }
    if (personal) {
      statItems.push({
        label: "Done today",
        value: formatNumber(doneToday),
        tone: doneToday > 0 ? "success" : "neutral",
        hint: "reports filed",
        href: "/portal/reports/daily",
      });
    }
    if (canSubmit) {
      statItems.push({
        label: "To submit",
        value: formatNumber(pending?.to_submit ?? 0),
        tone: (pending?.to_submit ?? 0) > 0 ? "warning" : "neutral",
        hint: "drafts and corrections",
        href: "/portal/reports/daily?status=draft",
      });
    }
    if (canVerify) {
      statItems.push({
        label: "Awaiting verification",
        value: formatNumber(pending?.awaiting_verification ?? 0),
        tone: (pending?.awaiting_verification ?? 0) > 0 ? "info" : "neutral",
        href: "/portal/reports/daily?status=submitted",
      });
    }
    if (!canVerify) {
      statItems.push({
        label: "Returned",
        value: formatNumber(returnedCount),
        tone: returnedCount > 0 ? "warning" : "neutral",
        href: "/portal/reports/daily?status=returned",
      });
    }
    statItems.push({
      label: "Missing today",
      value: expectation ? formatNumber(expectation.pending) : "—",
      tone: (expectation?.pending ?? 0) > 0 ? "critical" : "success",
      hint: expectation ? `of ${expectation.expected} expected` : undefined,
      href: "/portal/reports/daily",
    });
  }

  return (
    <div>
      <PageHeader
        title="My dashboard"
        subtitle={subtitle}
        actions={
          <>
            {can("dpr.create") && (
              <Link href={entry} className={buttonVariants({ variant: "default" })}>
                <ClipboardList className="size-4" /> New DPR
              </Link>
            )}
            {can("excel_import.upload") && (
              <Link
                href="/portal/reports/excel"
                className={buttonVariants({ variant: "outline" })}
              >
                <FileSpreadsheet className="size-4" /> Upload Excel
              </Link>
            )}
          </>
        }
      />

      <StatBoxes items={statItems} />

      {isSse && returnedCount > 0 ? (
        <div className="mb-5 -mt-2">
          <Link
            href="/portal/reports?tab=returned"
            className="text-[13px] font-medium text-[#996515] hover:underline"
          >
            {returnedCount} report{returnedCount > 1 ? "s" : ""} require correction →
          </Link>
        </div>
      ) : null}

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
                  <LoadingRows columns={3} rows={3} />
                </tbody>
              </table>
            </div>
          ) : projects.data && projects.data.length > 0 ? (
            <TableShell className="border-0">
              <DataTable headers={["Project", "Report status", "Action"]}>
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
          <Panel title="My projects" description="Assigned work with current progress" flush>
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
                      <ProgressBar value={project.indicative_progress} showLabel overdue={project.is_overdue} onHold={project.status === "on_hold"} />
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

    </div>
  );
}
