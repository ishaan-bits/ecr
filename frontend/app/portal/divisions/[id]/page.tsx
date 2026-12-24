"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DivisionDashboard } from "@/lib/api/types";
import { useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { MetricStrip, ProgressBar } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge, DelayBadge } from "@/components/shared/StatusBadge";

export default function DivisionDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const { data: options } = useOptions();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["division-dashboard", id, category, status],
    queryFn: () =>
      api.get<DivisionDashboard>(`/divisions/${id}/dashboard/`, {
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
            <Link href="/portal/divisions" className="h-8 inline-flex items-center rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground">
              Back to divisions
            </Link>
          }
        />
      </Panel>
    );
  }

  const division = data.division;

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Management Portal", href: "/portal/dashboard" },
              { label: "Divisions", href: "/portal/divisions" },
              { label: division.name },
            ]}
          />
        }
        title={division.name}
        subtitle={
          <>
            {division.code} · Divisional S&amp;T monitoring
            {division.description ? ` · ${division.description}` : ""}
          </>
        }
        actions={
          <>
            <span className="text-[11.5px] text-muted-foreground">
              {formatDateTime(data.generated_at)}
            </span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
            >
              <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </>
        }
      />

      <ReviewLinks division={division.id} />
      <Toolbar>
        <div className="flex flex-col gap-1">
          <label htmlFor="div-category" className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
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
          <label htmlFor="div-status" className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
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

      <MetricStrip
        className="mb-4"
        items={[
          { label: "Total projects", value: formatNumber(data.metrics.total_projects) },
          { label: "Active", value: formatNumber(data.metrics.active_projects), tone: "info" },
          { label: "Completed", value: formatNumber(data.metrics.completed_projects), tone: "success" },
          {
            label: "Delayed",
            value: formatNumber(data.metrics.delayed_projects),
            tone: data.metrics.delayed_projects > 0 ? "critical" : "default",
          },
          {
            label: "Reports submitted",
            value: formatNumber(data.metrics.reports_submitted),
            hint: `of ${data.metrics.reports_expected} expected`,
            tone: "success",
          },
          {
            label: "Reports pending",
            value: formatNumber(data.metrics.reports_pending),
            hint: `for ${formatDate(data.report_expectation.date)}`,
            tone: data.metrics.reports_pending > 0 ? "warning" : "success",
          },
          { label: "On hold", value: formatNumber(data.metrics.on_hold_projects) },
        ]}
      />

      <div className="mb-4">
        <Panel
          title="Project portfolio"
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
                "Category",
                "Status",
                "Priority",
                "Target date",
                "Progress",
                "Latest report",
                "Contractor",
              ]}
              minWidth={980}
            >
              {data.projects.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <EmptyState title="No projects match these filters" />
                  </td>
                </tr>
              ) : (
                data.projects.map((project) => (
                  <tr key={project.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                    <td className="px-3 py-2.5 pl-4">
                      <Link href={`/portal/projects/${project.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                        {project.project_code}
                      </Link>
                      <div className="text-[12px] text-muted-foreground">{project.project_name}</div>
                    </td>
                    <TextCell className="text-muted-foreground">{project.category_label}</TextCell>
                    <TextCell>
                      <StatusBadge status={project.status} label={project.status_label} />
                      {project.is_overdue ? (
                        <span className="ml-1.5 inline-flex items-center text-[11.5px] font-medium text-[#b42318]">
                          overdue
                        </span>
                      ) : null}
                    </TextCell>
                    <TextCell className="text-muted-foreground">{project.priority}</TextCell>
                    <TextCell className="num">{formatDate(project.target_date)}</TextCell>
                    <td className="w-40 px-3 py-2.5">
                      <ProgressBar value={project.indicative_progress} showLabel />
                    </td>
                    <TextCell className="text-muted-foreground">{formatDate(project.latest_report_date)}</TextCell>
                    <TextCell className="text-muted-foreground">{project.contractor_name ?? "—"}</TextCell>
                  </tr>
                ))
              )}
            </DataTable>
          </TableShell>
        </Panel>
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Panel title="Project status summary" flush className="xl:col-span-1">
          <div className="p-4">
            <ul className="space-y-2.5">
              {data.status_distribution
                .filter((row) => row.count > 0)
                .map((row) => (
                  <li key={row.status} className="flex items-center justify-between text-[12.5px]">
                    <StatusBadge status={row.status} label={row.label} />
                    <span className="num font-medium">{row.count}</span>
                  </li>
                ))}
            </ul>
            <div className="mt-4 border-t border-dashed border-border pt-3">
              <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Manpower reported
              </h3>
              <p className="text-[21px] font-semibold num">
                {formatNumber(data.manpower_summary.total_activity_deployments)}
              </p>
              <p className="text-[11.5px] text-muted-foreground">
                activity-level deployments over {data.manpower_summary.days_covered} reporting days
              </p>
              <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                {data.manpower_summary.note}
              </p>
            </div>
          </div>
        </Panel>

        <Panel title="Upcoming deadlines" description="Next 60 days" flush className="xl:col-span-1">
          <TableShell className="border-0" maxHeight="300px">
            <DataTable headers={["Project", "Target", "In"]}>
              {data.upcoming_deadlines.length === 0 ? (
                <tr>
                  <td colSpan={3}>
                    <EmptyState title="No upcoming deadlines" />
                  </td>
                </tr>
              ) : (
                data.upcoming_deadlines.map((row) => (
                  <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                    <td className="px-3 py-2.5 pl-4">
                      <Link href={`/portal/projects/${row.id}`} className="font-medium text-primary hover:underline">
                        {row.project_code}
                      </Link>
                    </td>
                    <TextCell className="num">{formatDate(row.target_date)}</TextCell>
                    <TextCell>
                      <DelayBadge days={-row.days_remaining} />
                    </TextCell>
                  </tr>
                ))
              )}
            </DataTable>
          </TableShell>
        </Panel>

        <Panel title="Delayed activities" description="Activity target dates already passed" flush className="xl:col-span-1">
          <TableShell className="border-0" maxHeight="300px">
            <DataTable headers={["Activity", "Project", "Target", "Remaining"]}>
              {data.delayed_activities.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState title="No delayed activities" description="Every activity target date is still ahead." />
                  </td>
                </tr>
              ) : (
                data.delayed_activities.map((row) => (
                  <tr key={row.activity_id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                    <td className="px-3 py-2.5 pl-4">
                      <div className="font-medium">{row.activity_name}</div>
                      <div className="text-[11.5px] text-muted-foreground">{row.activity_code}</div>
                    </td>
                    <TextCell className="text-muted-foreground">{row.project_code}</TextCell>
                    <TextCell className="num">{formatDate(row.target_date)}</TextCell>
                    <TextCell className="num text-[#b42318]">
                      {formatNumber(row.remaining_quantity)} {row.unit}
                    </TextCell>
                  </tr>
                ))
              )}
            </DataTable>
          </TableShell>
        </Panel>
      </div>

      <Panel
        title="Recent daily progress submissions"
        description={`${division.name} — latest filed reports`}
        actions={
          <Link href={`/portal/reports/daily?division=${division.id}`} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
            All reports <ArrowRight className="size-3.5" />
          </Link>
        }
        flush
      >
        <TableShell className="border-0">
          <DataTable headers={["Date", "Project", "Status", "Entries", "Updated"]}>
            {data.recent_reports.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <EmptyState title="No reports yet for this division" />
                </td>
              </tr>
            ) : (
              data.recent_reports.map((row) => (
                <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <TextCell className="num">{formatDate(row.reporting_date)}</TextCell>
                  <td className="px-3 py-2.5">
                    <Link href={`/portal/projects/${row.project_id}`} className="font-medium text-primary hover:underline">
                      {row.project_code}
                    </Link>
                    <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                  </td>
                  <TextCell>
                    <StatusBadge status={row.status} label={row.status_label} />
                  </TextCell>
                  <NumericCell>{row.entry_count}</NumericCell>
                  <TextCell className="text-muted-foreground">{formatDateTime(row.updated_at)}</TextCell>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </Panel>
    </div>
  );
}

function ReviewLinks({division}: {division:number}) {
  const {can} = useAuth();
  return <div className="mb-3 flex flex-wrap gap-4 text-[13px] font-medium text-primary">
    {can("dpr.verify") && <Link href={`/portal/reports/daily?division=${division}&status=submitted`}>Awaiting verification →</Link>}
    {can("dpr.approve") && <Link href={`/portal/reports/daily?division=${division}&status=reviewed`}>Awaiting approval →</Link>}
    {can("weekly.view") && <Link href={`/portal/reports/weekly?division=${division}`}>Weekly progress →</Link>}
  </div>;
}
