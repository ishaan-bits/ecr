"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DashboardMetrics, DivisionDashboard, ProjectRow } from "@/lib/api/types";
import { useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { StatBoxes } from "@/components/shared/StatBox";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";

interface PendingReviewRow {
  id: number;
  project_id: number;
  project_code: string;
  project_name: string;
  submitted_by: string | null;
  reporting_date: string;
  submitted_at: string | null;
  status: string;
  status_label: string;
}

type DivisionDashboardPayload = Omit<DivisionDashboard, "metrics" | "projects"> & {
  metrics: DashboardMetrics & { pending_verification: number };
  projects: (ProjectRow & { assigned_sse: string[] })[];
  deputy_cste: string | null;
  sse_list: { id: number; display_name: string; employee_code: string }[];
  pending_review: PendingReviewRow[];
  returned_count: number;
};

export default function DivisionDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const { can } = useAuth();
  const { data: options } = useOptions();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["division-dashboard", id, category, status],
    queryFn: () =>
      api.get<DivisionDashboardPayload>(`/divisions/${id}/dashboard/`, {
        query: { category: category || undefined, status: status || undefined },
      }),
    enabled: Boolean(id),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded bg-[#eef1f4]" />
        <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
        <div className="h-64 animate-pulse rounded bg-[#eef1f4]" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Panel>
        <EmptyState
          title="Could not load this division"
          description={(error as Error)?.message ?? "Division not found."}
            action={
              <Link href="/portal/divisions" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Back to divisions
              </Link>
            }
        />
      </Panel>
    );
  }

  const division = data.division;
  const pendingRows = data.pending_review.slice(0, 10);

  return (
    <div>
      <PageHeader
        title={division.name}
        subtitle={
          <>
            {division.code} · Deputy CSTE{data.deputy_cste ? ` ${data.deputy_cste}` : ""} · Signal and Telecommunication
          </>
        }
        actions={
          <>
            <span className="text-[12px] text-muted-foreground num">
              {formatDateTime(data.generated_at)}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              aria-label="Refresh division dashboard"
            >
              <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      <Toolbar>
        <div className="flex flex-col gap-1">
          <label htmlFor="div-category" className="text-[12px] font-medium text-[#495869]">
            Category
          </label>
          <SelectControl
            id="div-category"
            value={category}
            onChange={setCategory}
            options={options?.project_categories ?? []}
            placeholder="All categories"
            className="w-52"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="div-status" className="text-[12px] font-medium text-[#495869]">
            Status
          </label>
          <SelectControl
            id="div-status"
            value={status}
            onChange={setStatus}
            options={options?.project_statuses ?? []}
            placeholder="All statuses"
            className="w-44"
          />
        </div>
        <div className="mb-0.5 ml-auto text-[11.5px] text-muted-foreground">
          Indicative division progress:{" "}
          <span className="num font-medium text-foreground">
            {data.indicative_progress === null ? "—" : `${data.indicative_progress.toFixed(1)}%`}
          </span>
        </div>
      </Toolbar>

      <StatBoxes
        items={[
          {
            label: "Pending review",
            value: formatNumber(data.metrics.pending_verification),
            tone: data.metrics.pending_verification > 0 ? "warning" : "neutral",
            href: "/portal/reports/review",
          },
          {
            label: "Active",
            value: formatNumber(data.metrics.active_projects),
            tone: "info",
            href: `/portal/projects?division=${division.id}&status=in_progress`,
          },
          {
            label: "Delayed",
            value: formatNumber(data.metrics.delayed_projects),
            tone: data.metrics.delayed_projects > 0 ? "critical" : "neutral",
            href: `/portal/projects?division=${division.id}&overdue=1`,
          },
          {
            label: "Returned",
            value: formatNumber(data.returned_count),
            tone: data.returned_count > 0 ? "warning" : "neutral",
          },
          {
            label: "Reports pending",
            value: formatNumber(data.metrics.reports_pending),
            hint: `${data.metrics.reports_submitted} of ${data.metrics.reports_expected} submitted`,
            tone: data.metrics.reports_pending > 0 ? "warning" : "success",
            href: `/portal/reports/daily?division=${division.id}`,
          },
          {
            label: "On hold",
            value: formatNumber(data.metrics.on_hold_projects),
            tone: data.metrics.on_hold_projects > 0 ? "warning" : "neutral",
            href: `/portal/projects?division=${division.id}&status=on_hold`,
          },
        ]}
      />

      {can("dpr.verify") && (
        <Panel
          className="mb-4"
          title="Reports awaiting review"
          description="Oldest submissions first"
          actions={
            data.pending_review.length > 10 ? (
              <Link
                href="/portal/reports?tab=pending"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
              >
                View all <ArrowRight className="size-3.5" />
              </Link>
            ) : undefined
          }
          flush
        >
          <TableShell className="border-0" maxHeight="420px">
            <DataTable
              headers={["Project", "Submitted by", "Reporting date", "Submitted at", "Status", "Action"]}
              minWidth={940}
            >
              {pendingRows.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      title="Nothing to review"
                      description="Every submitted report in this division has been verified."
                    />
                  </td>
                </tr>
              ) : (
                pendingRows.map((row) => {
                  const entryHref = `/portal/reports/daily/entry?project=${row.project_id}&date=${row.reporting_date}`;
                  return (
                    <tr
                      key={row.id}
                      className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                    >
                      <td className="px-3 py-2.5 pl-4">
                        <Link href={entryHref} className="font-medium text-primary underline-offset-2 hover:underline">
                          {row.project_code}
                        </Link>
                        <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                      </td>
                      <TextCell className="whitespace-nowrap text-muted-foreground">
                        {row.submitted_by ?? "—"}
                      </TextCell>
                      <TextCell className="num whitespace-nowrap">{formatDate(row.reporting_date)}</TextCell>
                      <TextCell className="num whitespace-nowrap text-muted-foreground">
                        {formatDateTime(row.submitted_at)}
                      </TextCell>
                      <TextCell>
                        <StatusBadge status={row.status} label={row.status_label} />
                      </TextCell>
                      <TextCell>
                        <Link
                          href={entryHref}
                          className="whitespace-nowrap font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Review →
                        </Link>
                      </TextCell>
                    </tr>
                  );
                })
              )}
            </DataTable>
          </TableShell>
        </Panel>
      )}

      <Panel
        className="mb-4"
        title="Division projects"
        description="Click a project to open its detail page"
        actions={
          <Link
            href={`/portal/projects?division=${division.id}`}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
          >
            Open project list <ArrowRight className="size-3.5" />
          </Link>
        }
        flush
      >
        <TableShell className="border-0" maxHeight="440px">
          <DataTable
            headers={[
              "Project",
              "Assigned SSE",
              "Category",
              "Status",
              "Priority",
              "Target date",
              "Progress",
              "Latest report",
              "Contractor",
            ]}
            minWidth={1120}
          >
            {data.projects.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <EmptyState title="No projects match these filters" />
                </td>
              </tr>
            ) : (
              data.projects.map((project) => (
                <tr key={project.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                  <td className="px-3 py-2.5 pl-4">
                    <Link href={`/portal/projects/${project.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                      {project.project_code}
                    </Link>
                    <div className="text-[12px] text-muted-foreground">{project.project_name}</div>
                  </td>
                  <TextCell className="whitespace-nowrap text-[13px] text-[#495869]">
                    {project.assigned_sse.length > 0 ? (
                      project.assigned_sse.join(", ")
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TextCell>
                  <TextCell className="text-muted-foreground">{project.category_label}</TextCell>
                  <TextCell>
                    <StatusBadge status={project.status} label={project.status_label} />
                    {project.is_overdue ? (
                      <span className="ml-1.5 inline-flex items-center text-[11.5px] font-medium text-[#b42318]">
                        overdue
                      </span>
                    ) : null}
                  </TextCell>
                  <TextCell>
                    <StatusBadge status={project.priority} />
                  </TextCell>
                  <TextCell className="num">{formatDate(project.target_date)}</TextCell>
                  <td className="w-40 px-3 py-2.5">
                    <ProgressBar value={project.indicative_progress} showLabel overdue={project.is_overdue} onHold={project.status === "on_hold"} />
                  </td>
                  <TextCell className="text-muted-foreground">{formatDate(project.latest_report_date)}</TextCell>
                  <TextCell className="text-muted-foreground">{project.contractor_name ?? "—"}</TextCell>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </Panel>

      {can("users.view") && (
        <Panel
          className="mb-4"
          title="Assigned SSEs"
          description="Signal and Telecommunication section engineers in this division"
          flush
        >
          <TableShell className="border-0">
            <DataTable headers={["Name", "Employee code"]} minWidth={480}>
              {data.sse_list.length === 0 ? (
                <tr>
                  <td colSpan={2}>
                    <EmptyState
                      title="No SSEs assigned"
                      description="No active SSE role assignments in this division."
                    />
                  </td>
                </tr>
              ) : (
                data.sse_list.map((sse) => (
                  <tr
                    key={sse.id}
                    className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                  >
                    <TextCell className="font-medium">{sse.display_name}</TextCell>
                    <TextCell className="num text-muted-foreground">{sse.employee_code}</TextCell>
                  </tr>
                ))
              )}
            </DataTable>
          </TableShell>
        </Panel>
      )}
    </div>
  );
}
