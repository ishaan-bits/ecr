"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { useDivisions, useHeadquartersDashboard, useOptions } from "@/lib/hooks";
import { formatDate, formatNumber, formatDateTime } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { MetricStrip, ProgressBar } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge, DelayBadge } from "@/components/shared/StatusBadge";
import type { Option } from "@/lib/api/types";

function StatusDistribution({
  rows,
}: {
  rows: { status: string; label: string; count: number }[];
}) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const colors: Record<string, string> = {
    in_progress: "#245b89",
    planned: "#8a97a4",
    completed: "#237a57",
    on_hold: "#a66a15",
    cancelled: "#c4cbd2",
  };
  if (total === 0) {
    return <EmptyState title="No projects match the current filters" />;
  }
  return (
    <div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-[2px] bg-[#eef1f4]" aria-hidden>
        {rows
          .filter((row) => row.count > 0)
          .map((row) => (
            <div
              key={row.status}
              style={{
                width: `${(row.count / total) * 100}%`,
                backgroundColor: colors[row.status] ?? "#8a97a4",
              }}
              title={`${row.label}: ${row.count}`}
            />
          ))}
      </div>
      <ul className="mt-3 space-y-2">
        {rows
          .filter((row) => row.count > 0)
          .map((row) => (
            <li key={row.status} className="flex items-center justify-between gap-2 text-[12.5px]">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: colors[row.status] ?? "#8a97a4" }}
                  aria-hidden
                />
                <span className="truncate text-foreground">{row.label}</span>
              </span>
              <span className="shrink-0 num font-medium">
                {row.count}
                <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">
                  ({Math.round((row.count / total) * 100)}%)
                </span>
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

export default function HeadquartersDashboardPage() {
  const [division, setDivision] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const { can } = useAuth();
  const allowed = can("dashboard.view_zone");

  const { data, isLoading, isError, error, refetch, isFetching } = useHeadquartersDashboard({
    division,
    category,
    status,
  }, allowed);
  const { data: options } = useOptions();
  const { data: divisionsData } = useDivisions();

  const divisionOptions: Option[] = React.useMemo(
    () => [
      ...(divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    ],
    [divisionsData],
  );

  const dashboard = data;

  if (!allowed) {
    return (
      <div>
        <PageHeader
          breadcrumbs={
            <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Headquarters Overview" }]} />
          }
          title="Headquarters Overview"
        />
        <Panel>
          <EmptyState
            title="Zonal access required"
            description="Your assignment does not include the zone-wide headquarters dashboard. Open your own dashboard to see the records you are authorised for."
            action={
              <Link
                href="/portal/dashboard"
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
              >
                Go to my dashboard <ArrowRight className="size-3.5" />
              </Link>
            }
          />
        </Panel>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={<Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Headquarters Overview" }]} />}
        title="Headquarters Overview"
        subtitle={
          <>
            Signal and Telecommunication Department · East Central Railway, Hajipur
          </>
        }
        actions={
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
          >
            <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <Toolbar>
        <div className="flex flex-col gap-1">
          <label htmlFor="hq-division" className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
            Division
          </label>
          <SelectControl
            id="hq-division"
            value={division}
            onChange={setDivision}
            options={divisionOptions}
            placeholder="All divisions"
            className="w-52"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hq-category" className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
            Project category
          </label>
          <SelectControl
            id="hq-category"
            value={category}
            onChange={setCategory}
            options={options?.project_categories ?? []}
            placeholder="All categories"
            className="w-52"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hq-status" className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
            Project status
          </label>
          <SelectControl
            id="hq-status"
            value={status}
            onChange={setStatus}
            options={options?.project_statuses ?? []}
            placeholder="All statuses"
            className="w-44"
          />
        </div>
        {(division || category || status) && (
          <button
            type="button"
            onClick={() => {
              setDivision("");
              setCategory("");
              setStatus("");
            }}
            className="mb-0.5 h-8 rounded-[3px] px-2.5 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
          >
            Clear filters
          </button>
        )}
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {dashboard ? `Generated ${formatDateTime(dashboard.generated_at)}` : ""}
        </span>
      </Toolbar>

      {isError ? (
        <Panel>
          <EmptyState
            title="Could not load the dashboard"
            description={(error as Error)?.message ?? "Unexpected error."}
            action={
              <button
                type="button"
                onClick={() => void refetch()}
                className="h-8 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
              >
                Try again
              </button>
            }
          />
        </Panel>
      ) : null}

      {dashboard ? (
        <>
          <MetricStrip
            items={[
              { label: "Total projects", value: formatNumber(dashboard.metrics.total_projects) },
              {
                label: "Active projects",
                value: formatNumber(dashboard.metrics.active_projects),
                tone: "info",
              },
              {
                label: "Completed",
                value: formatNumber(dashboard.metrics.completed_projects),
                tone: "success",
              },
              {
                label: "Delayed projects",
                value: formatNumber(dashboard.metrics.delayed_projects),
                tone: dashboard.metrics.delayed_projects > 0 ? "critical" : "default",
                hint: "Target date passed",
              },
              {
                label: "Reports submitted",
                value: formatNumber(dashboard.metrics.reports_submitted),
                hint: `for ${formatDate(dashboard.report_expectation.date)}`,
                tone: "success",
              },
              {
                label: "Reports not submitted",
                value: formatNumber(dashboard.metrics.reports_pending),
                hint: `of ${dashboard.metrics.reports_expected} expected`,
                tone: dashboard.metrics.reports_pending > 0 ? "warning" : "success",
              },
              {
                label: "On hold",
                value: formatNumber(dashboard.metrics.on_hold_projects),
                tone: dashboard.metrics.on_hold_projects > 0 ? "warning" : "default",
              },
            ]}
            className="mb-4"
          />

          <div className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel
              title="Division-wise project overview"
              description="Click a division to open its dashboard"
              flush
            >
              <TableShell className="border-0">
                <DataTable
                  headers={[
                    "Division",
                    "Total",
                    "Active",
                    "Completed",
                    "Delayed",
                    "Indicative progress",
                    "Latest report",
                    "",
                  ]}
                >
                  {isLoading ? (
                    <LoadingRows columns={8} rows={5} />
                  ) : dashboard.divisions.length === 0 ? (
                    <tr>
                      <td colSpan={8}>
                        <EmptyState title="No divisions match the current filters" />
                      </td>
                    </tr>
                  ) : (
                    dashboard.divisions.map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link
                            href={`/portal/divisions/${row.id}`}
                            className="font-medium text-primary underline-offset-2 hover:underline"
                          >
                            {row.name}
                          </Link>
                          <span className="ml-1.5 text-[11.5px] text-muted-foreground">{row.code}</span>
                        </td>
                        <NumericCell>{row.total_projects}</NumericCell>
                        <NumericCell>{row.active_projects}</NumericCell>
                        <NumericCell>{row.completed_projects}</NumericCell>
                        <NumericCell>
                          <span className={row.delayed_projects > 0 ? "font-medium text-[#b42318]" : "text-muted-foreground"}>
                            {row.delayed_projects}
                          </span>
                        </NumericCell>
                        <td className="w-44 px-3 py-2.5">
                          <ProgressBar value={row.indicative_progress} showLabel />
                        </td>
                        <TextCell className="text-muted-foreground">{formatDate(row.latest_report_date)}</TextCell>
                        <td className="px-3 py-2.5 pr-4 text-right">
                          <Link
                            href={`/portal/divisions/${row.id}`}
                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                          >
                            View <ArrowRight className="size-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <Panel title="Project status distribution" description="Current portfolio mix">
              {divisionsData?.divisions.filter(d => d.unit_type === "headquarters").map(d => <Link key={d.id} className="mb-3 block border-b pb-3 text-sm text-primary hover:underline" href={`/portal/projects?division=${d.id}`}>{d.name} · {d.total_projects} headquarters projects →</Link>)}
              <StatusDistribution rows={dashboard.status_distribution} />
              <p className="mt-4 border-t border-dashed border-border pt-2.5 text-[11.5px] leading-4 text-muted-foreground">
                Indicative progress is the unweighted average of measurable activity completion
                percentages (capped at 100% per activity). It is a demonstration measure, not an
                official railway progress methodology.
              </p>
            </Panel>
          </div>

          <div className="mb-4 grid gap-4 xl:grid-cols-2">
            <Panel
              title="Projects requiring attention"
              description="Overdue targets, held work and near-term completions"
              flush
            >
              <TableShell className="border-0" maxHeight="320px">
                <DataTable headers={["Project", "Division", "Status", "Target date", "Progress", "Reason"]}>
                  {dashboard.attention.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState title="Nothing needs attention" description="No overdue, held or near-deadline projects in this selection." />
                      </td>
                    </tr>
                  ) : (
                    dashboard.attention.map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link href={`/portal/projects/${row.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                            {row.project_code}
                          </Link>
                          <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                        </td>
                        <TextCell className="text-muted-foreground">{row.division_code}</TextCell>
                        <TextCell>
                          <StatusBadge status={row.status} label={row.status_label} />
                        </TextCell>
                        <TextCell className="num text-muted-foreground">{formatDate(row.target_date)}</TextCell>
                        <td className="w-28 px-3 py-2.5">
                          <ProgressBar value={row.indicative_progress} showLabel />
                        </td>
                        <TextCell>
                          <span
                            className={
                              row.reason.includes("passed")
                                ? "text-[#b42318]"
                                : row.reason.includes("hold")
                                  ? "text-[#a66a15]"
                                  : "text-muted-foreground"
                            }
                          >
                            {row.reason}
                          </span>
                        </TextCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <Panel title="Upcoming deadlines" description="Completion targets in the next 45 days" flush>
              <TableShell className="border-0" maxHeight="320px">
                <DataTable headers={["Project", "Division", "Target date", "Days remaining", "Progress"]}>
                  {dashboard.upcoming_deadlines.length === 0 ? (
                    <tr>
                      <td colSpan={5}>
                        <EmptyState title="No deadlines in the next 45 days" />
                      </td>
                    </tr>
                  ) : (
                    dashboard.upcoming_deadlines.map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link href={`/portal/projects/${row.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                            {row.project_code}
                          </Link>
                          <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                        </td>
                        <TextCell className="text-muted-foreground">{row.division_code}</TextCell>
                        <TextCell className="num">{formatDate(row.target_date)}</TextCell>
                        <TextCell>
                          <DelayBadge days={-row.days_remaining} />
                        </TextCell>
                        <td className="w-28 px-3 py-2.5">
                          <ProgressBar value={row.indicative_progress} showLabel />
                        </td>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>
          </div>

          <Panel
            title="Recent daily progress submissions"
            description="Latest filed reports across the zone"
            actions={
              <Link
                href="/portal/reports/daily"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
              >
                All reports <ArrowRight className="size-3.5" />
              </Link>
            }
            flush
          >
            <TableShell className="border-0">
              <DataTable headers={["Reporting date", "Project", "Division", "Status", "Entries", "Updated"]}>
                {dashboard.recent_reports.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState title="No reports recorded yet" description="Daily progress submissions will appear here once field personnel begin reporting." />
                    </td>
                  </tr>
                ) : (
                  dashboard.recent_reports.map((row) => (
                    <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                      <TextCell className="num">{formatDate(row.reporting_date)}</TextCell>
                      <td className="px-3 py-2.5">
                        <Link href={`/portal/projects/${row.project_id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                          {row.project_code}
                        </Link>
                        <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                      </td>
                      <TextCell className="text-muted-foreground">{row.division_code}</TextCell>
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
        </>
      ) : !isError && isLoading ? (
        <Panel>
          <div className="space-y-3">
            <div className="h-16 animate-pulse rounded bg-[#eef1f4]" />
            <div className="h-40 animate-pulse rounded bg-[#eef1f4]" />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
