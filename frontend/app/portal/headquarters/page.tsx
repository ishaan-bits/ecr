"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { cn } from "cn";

import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { MetricStrip } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { DataTable, NumericCell, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  DashboardFilters,
  DEFAULT_RANGE,
  type DashboardFilterState,
  type RangeKey,
} from "@/components/shared/DashboardFilters";
import {
  ChartEmptyState,
  ChartLegend,
  ChartPanel,
  ChartSkeleton,
  DeadlineTimeline,
  HorizontalBars,
  InteractiveDonut,
  ReportingHeatmap,
  StackedBars,
  TrendChart,
  type StackedSegmentDef,
} from "@/components/charts";
import type { Option, Project } from "@/lib/api/types";
import type {
  MilestoneItem,
  OverviewPayload,
  ProjectsPayload,
  ReportingPayload,
  Severity,
} from "./types";

type TabKey = "overview" | "reporting" | "projects";

const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "reporting", label: "Reporting" },
  { key: "projects", label: "Project analytics" },
];

/** DashboardFilters RangeKey → backend /analytics/overview/ preset. */
const OVERVIEW_PRESETS: Record<RangeKey, string> = {
  today: "today",
  yesterday: "yesterday",
  last7: "7d",
  last30: "30d",
  last90: "90d",
  this_month: "month",
  last_month: "prev_month",
  this_quarter: "quarter",
  fy: "fy",
  custom: "custom",
};

const VERIFIED_PROGRESS_TITLE =
  "Unweighted mean of measurable activity completion from verified reports (capped at 100% per activity).";

const SEVERITY_COLORS: Record<Severity, string> = {
  high: "#C43D43",
  medium: "#A66B12",
  low: "#A3B3C6",
};

const DONUT_LINKS: Record<string, string> = {
  completed: "/portal/projects?status=completed",
  in_progress: "/portal/projects?status=in_progress",
  overdue: "/portal/projects?overdue=1",
  on_hold: "/portal/projects?status=on_hold",
  planned: "/portal/projects?status=planned",
  cancelled: "/portal/projects?status=cancelled",
};

const WORKFLOW_COLORS: Record<string, string> = {
  draft: "#A3B3C6",
  submitted: "#D99A32",
  reviewed: "#16805B",
  approved: "#16805B",
  returned: "#D65355",
};

const PORTFOLIO_SEGMENTS: StackedSegmentDef[] = [
  { key: "completed", label: "Completed", color: "#16805B" },
  { key: "in_progress", label: "In progress", color: "#2563A6" },
  { key: "overdue", label: "Overdue", color: "#C43D43" },
  { key: "planned", label: "Planned", color: "#A3B3C6" },
  { key: "on_hold", label: "On hold", color: "#A66B12" },
  { key: "cancelled", label: "Cancelled", color: "#718096" },
];

type DivisionSort = "progress" | "division" | "delayed";

const NULL_PROGRESS = -1;

function overviewQueryParams(
  range: RangeKey,
  from: string,
  to: string,
  division: string,
  project: string,
  category: string,
  status: string,
) {
  return {
    range: OVERVIEW_PRESETS[range] ?? OVERVIEW_PRESETS.last30,
    from: range === "custom" ? from : undefined,
    to: range === "custom" ? to : undefined,
    division: division || undefined,
    project: project || undefined,
    category: category || undefined,
    status: status || undefined,
  };
}

/**
 * The reporting endpoint accepts 7d | 14d | 30d | custom. Windows longer than
 * the presets keep their exact bounds via `custom` + from/to.
 */
function reportingQueryParams(
  range: RangeKey,
  from: string,
  to: string,
): { range: string; from?: string; to?: string } {
  if (range === "last7") return { range: "7d" };
  if (range === "last30") return { range: "30d" };
  return { range: "custom", from, to };
}

function formatProgressValue(value: number): string {
  if (value < NULL_PROGRESS) return "—";
  return `${Math.round(value * 10) / 10}%`;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function downloadCsv(filename: string, rows: unknown[][]): void {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function QueryError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <Panel>
      <EmptyState
        title="Could not load the dashboard"
        description={(error as Error | null)?.message ?? "Unexpected error."}
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    </Panel>
  );
}

function KpiSkeleton() {
  return (
    <div className="mb-4 grid grid-cols-2 overflow-hidden rounded-lg bg-card sm:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="px-5 py-4">
          <div className="skeleton h-3 w-24 rounded" />
          <div className="skeleton mt-2.5 h-8 w-16 rounded" />
        </div>
      ))}
    </div>
  );
}

function Figure({
  label,
  value,
  hint,
  tone,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "critical";
  href?: string;
}) {
  const body = (
    <>
      <div className="text-[12.5px] leading-4 text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 text-[24px] font-semibold leading-7 num tracking-[-0.01em]",
          tone === "critical" ? "text-[#c43d43]" : "text-foreground",
        )}
      >
        {value}
      </div>
      {hint ? (
        <div className="mt-0.5 text-[12px] leading-4 text-muted-foreground">{hint}</div>
      ) : null}
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {body}
      </Link>
    );
  }
  return <div className="px-2 py-1.5">{body}</div>;
}

function rangeChipClass(active: boolean): string {
  return cn(
    "h-7 rounded-md px-2.5 text-[12.5px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
  );
}

function OverviewTab({
  query,
  activeRange,
  onRangeChange,
}: {
  query: UseQueryResult<OverviewPayload, Error>;
  activeRange: RangeKey;
  onRangeChange: (range: RangeKey) => void;
}) {
  const router = useRouter();
  const [sortKey, setSortKey] = React.useState<DivisionSort>("progress");
  const data = query.data;

  const divisionRows = React.useMemo(() => {
    const rows = [...(data?.division_progress ?? [])];
    if (sortKey === "division") {
      rows.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortKey === "delayed") {
      rows.sort(
        (a, b) =>
          b.delayed_projects - a.delayed_projects || a.name.localeCompare(b.name),
      );
    } else {
      rows.sort((a, b) => {
        if (a.progress === null && b.progress === null) return 0;
        if (a.progress === null) return 1;
        if (b.progress === null) return -1;
        return b.progress - a.progress;
      });
    }
    return rows;
  }, [data, sortKey]);

  if (query.isError) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (query.isPending || !data) {
    return (
      <div>
        <KpiSkeleton />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ChartPanel title="Verified progress by division">
            <ChartSkeleton rows={5} />
          </ChartPanel>
          <ChartPanel title="Project status">
            <ChartSkeleton rows={3} />
          </ChartPanel>
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ChartPanel title="Verified progress trend">
            <ChartSkeleton />
          </ChartPanel>
          <ChartPanel title="Needs attention">
            <ChartSkeleton rows={4} />
          </ChartPanel>
        </div>
      </div>
    );
  }

  const kpis = data.kpis;

  return (
    <div>
      <MetricStrip
        className="mb-4"
        items={[
          {
            label: "Total projects",
            value: formatNumber(kpis.total_projects),
            href: "/portal/projects",
          },
          {
            label: "In progress",
            value: formatNumber(kpis.in_progress),
            tone: "info",
            href: "/portal/projects?status=in_progress",
          },
          {
            label: "Completed",
            value: formatNumber(kpis.completed),
            tone: "success",
            href: "/portal/projects?status=completed",
          },
          {
            label: "Delayed",
            value: formatNumber(kpis.delayed),
            tone: kpis.delayed > 0 ? "critical" : "default",
            hint: "Target date passed",
            href: "/portal/projects?overdue=1",
          },
          {
            label: "Verified progress",
            value: (
              <span title={VERIFIED_PROGRESS_TITLE}>
                {kpis.verified_progress === null
                  ? "—"
                  : `${formatNumber(kpis.verified_progress)}%`}
              </span>
            ),
            hint: "Verified indicative completion",
          },
          {
            label: "Pending verification",
            value: formatNumber(kpis.pending_verification),
            tone: kpis.pending_verification > 0 ? "warning" : "default",
            hint: "awaiting Deputy CSTE",
            href: "/portal/reports?tab=pending",
          },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ChartPanel
          title="Verified progress by division"
          subtitle="Verified indicative completion · click a row to open the division"
          actions={
            <select
              aria-label="Sort divisions"
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as DivisionSort)}
              className="h-8 cursor-pointer rounded-md border border-border-strong bg-card px-2 text-[12.5px] text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
            >
              <option value="progress">Progress</option>
              <option value="division">Division</option>
              <option value="delayed">Delayed</option>
            </select>
          }
        >
          <HorizontalBars
            data={divisionRows.map((row) => ({
              key: row.code,
              label: row.name,
              value: row.progress === null ? NULL_PROGRESS : row.progress,
              meta: `${row.measurable_projects} measurable · ${row.delayed_projects} delayed`,
              href: `/portal/divisions/${row.id}`,
            }))}
            max={100}
            unitLabel="%"
            valueFormatter={formatProgressValue}
            emptyText="No divisions match the current filters"
          />
        </ChartPanel>

        <ChartPanel title="Project status" subtitle="Mutually exclusive project states">
          <InteractiveDonut
            data={data.status_donut.items.map((item) => ({
              key: item.key,
              label: item.label,
              count: item.count,
            }))}
            total={data.status_donut.total}
            centerLabel="projects"
            emptyText="No projects in this selection."
            onSegmentClick={(key) => {
              const href = DONUT_LINKS[key];
              if (href) router.push(href);
            }}
          />
        </ChartPanel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ChartPanel
          title="Verified progress trend"
          subtitle={data.trend.label}
          actions={
            <div className="flex items-center gap-1">
              {(
                [
                  { key: "last7" as RangeKey, label: "7d" },
                  { key: "last30" as RangeKey, label: "30d" },
                  { key: "last90" as RangeKey, label: "90d" },
                ]
              ).map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => onRangeChange(chip.key)}
                  className={rangeChipClass(activeRange === chip.key)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          }
        >
          <TrendChart
            points={data.trend.points.map((point) => ({
              date: point.date,
              series: { verified: point.percent },
            }))}
            seriesOrder={[
              { key: "verified", label: "Verified progress", color: "#2B6CB0" },
            ]}
            yUnit="%"
            emptyText="No verified progress in this range."
            onPointClick={(date) =>
              router.push(`/portal/reports/daily?date_from=${date}&date_to=${date}`)
            }
          />
        </ChartPanel>

        <ChartPanel
          title="Needs attention"
          actions={
            <Link
              href="/portal/monitoring/deadlines"
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
            >
              View all <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          {data.attention.length === 0 ? (
            <ChartEmptyState text="Nothing needs attention." />
          ) : (
            <ul className="space-y-0.5">
              {data.attention.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.link}
                    className="flex items-start gap-2.5 rounded-md px-2 py-2 transition-colors duration-150 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span
                      className="mt-[7px] size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: SEVERITY_COLORS[item.severity] }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium leading-5 text-foreground">
                        {item.issue}
                      </span>
                      <span className="block text-[12.5px] leading-4 text-muted-foreground">
                        {item.project_code} · {item.division_code}
                      </span>
                    </span>
                    <span className="shrink-0 text-[12.5px] leading-5 num text-muted-foreground">
                      {formatDate(item.date)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </ChartPanel>
      </div>
    </div>
  );
}

function ReportingTab({
  query,
}: {
  query: UseQueryResult<ReportingPayload, Error>;
}) {
  const router = useRouter();
  const data = query.data;

  if (query.isError) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (query.isPending || !data) {
    return (
      <div className="space-y-4">
        <ChartPanel title="Daily reporting coverage">
          <ChartSkeleton rows={5} />
        </ChartPanel>
        <ChartPanel title="Reporting workflow">
          <ChartSkeleton rows={3} />
        </ChartPanel>
        <ChartPanel title="Division reporting">
          <ChartSkeleton rows={5} />
        </ChartPanel>
      </div>
    );
  }

  const { coverage, workflow, division_table: divisionTable, sse_performance: sse } = data;
  const workflowTotal = workflow.current_status.reduce(
    (sum, item) => sum + item.count,
    0,
  );

  const heatRows = coverage.divisions.map((division) => ({
    id: String(division.id),
    name: division.name,
    code: division.code,
    cells: Object.fromEntries(
      Object.entries(division.cells).map(([date, cell]) => [
        date,
        {
          state: cell.state,
          detail: `${cell.submitted}/${cell.expected} submitted`,
        },
      ]),
    ),
  }));

  return (
    <div className="space-y-4">
      <ChartPanel title="Daily reporting coverage" subtitle={coverage.note}>
        <ReportingHeatmap
          dates={coverage.dates}
          rows={heatRows}
          emptyText="No coverage for the selected range."
          onCellClick={(rowId, date) =>
            router.push(
              `/portal/reports/daily?date_from=${date}&date_to=${date}&division=${rowId}`,
            )
          }
        />
      </ChartPanel>

      <ChartPanel title="Reporting workflow">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <Figure
            label="Pending now"
            value={formatNumber(workflow.waiting.pending_total)}
            href="/portal/reports?tab=pending"
            hint={
              workflow.waiting.oldest_hours !== null
                ? `oldest ${workflow.waiting.oldest_hours}h`
                : undefined
            }
          />
          <Figure
            label={"Waiting >48h"}
            value={formatNumber(workflow.waiting.over_48h)}
            tone={workflow.waiting.over_48h > 0 ? "critical" : undefined}
            hint={`${formatNumber(workflow.waiting.over_24h)} over 24h`}
          />
          <Figure
            label="Verified in range"
            value={formatNumber(workflow.in_range.verified)}
          />
          <Figure
            label="Returned in range"
            value={formatNumber(workflow.in_range.returned)}
          />
        </div>

        {workflowTotal > 0 ? (
          <>
            <div
              className="mt-5 flex h-3 w-full overflow-hidden rounded-full"
              role="img"
              aria-label={workflow.current_status
                .filter((item) => item.count > 0)
                .map((item) => `${item.label} ${item.count}`)
                .join(", ")}
            >
              {workflow.current_status
                .filter((item) => item.count > 0)
                .map((item) => (
                  <div
                    key={item.key}
                    style={{
                      width: `${(item.count / workflowTotal) * 100}%`,
                      backgroundColor: WORKFLOW_COLORS[item.key] ?? "#A3B3C6",
                    }}
                  />
                ))}
            </div>
            <ChartLegend
              className="mt-3"
              aria-label="Report statuses"
              items={workflow.current_status.map((item) => ({
                key: item.key,
                label: item.label,
                color: WORKFLOW_COLORS[item.key] ?? "#A3B3C6",
                value: formatNumber(item.count),
              }))}
            />
          </>
        ) : (
          <ChartEmptyState text="No reports filed in this range." className="mt-4" />
        )}
      </ChartPanel>

      <ChartPanel
        title="Division reporting"
        subtitle="Expected and submitted yesterday · verified and returned in range"
        bodyClassName="px-0 pb-0 pt-2"
      >
        <TableShell maxHeight="420px">
          <DataTable
            minWidth={780}
            headers={[
              "Division",
              "Expected yesterday",
              "Submitted yesterday",
              "Pending",
              "Verified (range)",
              "Returned (range)",
            ]}
          >
            {divisionTable.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <EmptyState title="No divisions match the current filters" />
                </td>
              </tr>
            ) : (
              divisionTable.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => router.push(`/portal/divisions/${row.id}`)}
                  className="cursor-pointer border-b border-border last:border-0 transition-colors duration-150 hover:bg-secondary"
                >
                  <td className="py-3 pl-5 pr-3">
                    <span className="font-medium text-foreground">{row.name}</span>
                    <span className="ml-2 text-[11.5px] text-muted-foreground">
                      {row.code}
                    </span>
                  </td>
                  <NumericCell>{row.expected_yesterday}</NumericCell>
                  <NumericCell>{row.submitted_yesterday}</NumericCell>
                  <NumericCell>{row.pending}</NumericCell>
                  <NumericCell>{row.verified_in_range}</NumericCell>
                  <NumericCell>{row.returned_in_range}</NumericCell>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </ChartPanel>

      {sse.length > 0 ? (
        <ChartPanel
          title="SSE reporting activity"
          subtitle="Counts by submitting engineer · one report per project and date"
          bodyClassName="px-0 pb-0 pt-2"
        >
          <TableShell maxHeight="420px">
            <DataTable
              minWidth={920}
              headers={[
                "Engineer",
                "Projects",
                "Submitted (range)",
                "Verified (range)",
                "Returned (range)",
                "Pending",
                "Latest submission",
              ]}
            >
              {sse.map((row) => (
                <tr
                  key={row.profile_id}
                  className="border-b border-border last:border-0 transition-colors duration-150 hover:bg-secondary"
                >
                  <td className="py-3 pl-5 pr-3">
                    <span className="font-medium text-foreground">{row.name}</span>
                    <span className="ml-2 text-[11.5px] text-muted-foreground">
                      {row.employee_code}
                    </span>
                  </td>
                  <NumericCell>{row.projects}</NumericCell>
                  <NumericCell>{row.submitted_in_range}</NumericCell>
                  <NumericCell>{row.verified_in_range}</NumericCell>
                  <NumericCell>{row.returned_in_range}</NumericCell>
                  <NumericCell>{row.pending}</NumericCell>
                  <TextCell className="whitespace-nowrap text-muted-foreground num">
                    {formatDate(row.latest_submission)}
                  </TextCell>
                </tr>
              ))}
            </DataTable>
          </TableShell>
        </ChartPanel>
      ) : null}
    </div>
  );
}

function toTimelineItem(item: MilestoneItem) {
  return {
    id: String(item.id),
    label: item.project_name,
    sublabel: `${item.project_code} · ${item.division_code}`,
    date: item.target_date ?? "",
    days_remaining: item.days_remaining ?? 0,
    progress: item.progress,
    status: item.status,
  };
}

function ProjectsTab({
  query,
}: {
  query: UseQueryResult<ProjectsPayload, Error>;
}) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"count" | "percent">("count");
  const [horizon, setHorizon] = React.useState(30);
  const data = query.data;

  if (query.isError) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (query.isPending || !data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartPanel title="Project portfolio by division">
            <ChartSkeleton rows={5} />
          </ChartPanel>
          <ChartPanel title="Project categories">
            <ChartSkeleton rows={5} />
          </ChartPanel>
        </div>
        <ChartPanel title="Upcoming milestones">
          <ChartSkeleton rows={4} />
        </ChartPanel>
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartPanel title="Reported manpower trend">
            <ChartSkeleton />
          </ChartPanel>
          <ChartPanel title="Manpower by division">
            <ChartSkeleton rows={4} />
          </ChartPanel>
        </div>
      </div>
    );
  }

  const timelineItems = [
    ...data.milestones.overdue
      .filter((item) => item.target_date !== null && item.days_remaining !== null)
      .map(toTimelineItem),
    ...data.milestones.next_30
      .filter(
        (item) =>
          item.target_date !== null &&
          item.days_remaining !== null &&
          item.days_remaining <= horizon,
      )
      .map(toTimelineItem),
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartPanel
          title="Project portfolio by division"
          subtitle="Mutually exclusive states per division"
          actions={
            <div className="flex overflow-hidden rounded-md border border-border-strong">
              {(["count", "percent"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={cn(
                    "h-8 px-3 text-[12.5px] font-medium transition-colors duration-150",
                    mode === value
                      ? "bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {value === "count" ? "Count" : "Percent"}
                </button>
              ))}
            </div>
          }
          height={320}
        >
          <StackedBars
            data={data.portfolio_by_division.map((row) => ({
              key: row.code,
              label: row.name,
              segments: {
                completed: row.completed,
                in_progress: row.in_progress,
                overdue: row.overdue,
                planned: row.planned,
                on_hold: row.on_hold,
                cancelled: row.cancelled,
              },
            }))}
            segmentOrder={PORTFOLIO_SEGMENTS}
            mode={mode}
            height={240}
            emptyText="No divisions match the current filters."
            onSegmentClick={(rowKey) => {
              const row = data.portfolio_by_division.find(
                (item) => item.code === rowKey,
              );
              if (row) router.push(`/portal/divisions/${row.id}`);
            }}
          />
        </ChartPanel>

        <ChartPanel
          title="Project categories"
          subtitle="Project counts by category"
          height={320}
        >
          <HorizontalBars
            data={data.categories.map((category) => ({
              key: category.key,
              label: category.label,
              value: category.total,
              meta: `${category.active} active · ${category.overdue} overdue${
                category.progress !== null ? ` · ${category.progress}% verified` : ""
              }`,
              href: `/portal/projects?category=${category.key}`,
            }))}
            unitLabel=""
            valueFormatter={(value) => String(value)}
            emptyText="No categories in this selection."
          />
        </ChartPanel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ChartPanel
          title="Upcoming milestones"
          subtitle="Overdue targets first, then the nearest deadlines"
          actions={
            <div className="flex items-center gap-1">
              {[7, 15, 30].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setHorizon(days)}
                  className={rangeChipClass(horizon === days)}
                >
                  {`Next ${days} days`}
                </button>
              ))}
            </div>
          }
          height={340}
        >
          <DeadlineTimeline
            items={timelineItems}
            horizonDays={horizon}
            onOpen={(id) => router.push(`/portal/projects/${id}`)}
          />
        </ChartPanel>

        <ChartPanel
          title="Missing target date"
          subtitle="In-progress projects without a target date"
          bodyClassName="px-0 pb-0 pt-2"
          height={340}
        >
          <TableShell maxHeight="300px">
            <DataTable compact headers={["Project", "Division", "Status"]}>
              {data.milestones.missing_target.length === 0 ? (
                <tr>
                  <td colSpan={3}>
                    <EmptyState title="Every project has a target date" />
                  </td>
                </tr>
              ) : (
                data.milestones.missing_target.slice(0, 5).map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => router.push(`/portal/projects/${item.id}`)}
                    className="cursor-pointer border-b border-border last:border-0 transition-colors duration-150 hover:bg-secondary"
                  >
                    <td className="py-2.5 pl-5 pr-3">
                      <div className="font-medium text-foreground">
                        {item.project_code}
                      </div>
                      <div className="truncate text-[12px] text-muted-foreground">
                        {item.project_name}
                      </div>
                    </td>
                    <TextCell compact className="text-muted-foreground">
                      {item.division_code}
                    </TextCell>
                    <TextCell compact>
                      <StatusBadge status={item.status} label={item.status_label} />
                    </TextCell>
                  </tr>
                ))
              )}
            </DataTable>
          </TableShell>
        </ChartPanel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartPanel title="Reported manpower trend" subtitle={data.manpower.note}>
          <TrendChart
            points={data.manpower.trend.map((day) => ({
              date: day.date,
              series: { manpower: day.total },
            }))}
            seriesOrder={[
              { key: "manpower", label: "Reported manpower", color: "#147D79" },
            ]}
            yUnit=" persons"
            emptyText="No manpower reported in this range."
          />
        </ChartPanel>

        <ChartPanel
          title="Manpower by division"
          subtitle="Person-days reported across the range"
        >
          <HorizontalBars
            data={data.manpower.by_division.map((row) => ({
              key: String(row.id),
              label: row.name,
              value: row.total,
              href: `/portal/divisions/${row.id}`,
            }))}
            unitLabel=""
            valueFormatter={(value) => String(value)}
            emptyText="No manpower reported in this range."
          />
        </ChartPanel>
      </div>
    </div>
  );
}

function PageFallback() {
  return (
    <div className="space-y-3">
      <div className="skeleton h-16 rounded-lg" />
      <div className="skeleton h-64 rounded-lg" />
    </div>
  );
}

function HeadquartersDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { can } = useAuth();
  const allowed = can("dashboard.view_zone");

  const rawTab = searchParams.get("tab");
  const tab: TabKey =
    rawTab === "reporting" || rawTab === "projects" ? rawTab : "overview";

  const [filterState, setFilterState] =
    React.useState<DashboardFilterState | null>(null);

  const { data: divisionsData } = useDivisions();
  const { data: options } = useOptions();
  const { data: projectList } = useQuery({
    queryKey: ["hq-project-options", filterState?.params.division ?? ""],
    queryFn: () =>
      api.get<Project[]>("/projects/", {
        query: {
          division: filterState?.params.division || undefined,
          limit: 300,
        },
      }),
    enabled: allowed,
    staleTime: 60_000,
  });

  const divisionOptions: Option[] = React.useMemo(
    () =>
      (divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    [divisionsData],
  );
  const projectOptions: Option[] = React.useMemo(
    () =>
      (projectList ?? []).map((row) => ({
        value: String(row.id),
        label: `${row.project_code} — ${row.project_name}`,
      })),
    [projectList],
  );
  const categoryOptions = options?.project_categories ?? [];
  const statusOptions = options?.project_statuses ?? [];

  const range = filterState?.range ?? DEFAULT_RANGE;
  const from = filterState?.from ?? "";
  const to = filterState?.to ?? "";
  const division = filterState?.params.division ?? "";
  const project = filterState?.params.project ?? "";
  const category = filterState?.params.category ?? "";
  const status = filterState?.params.status ?? "";

  const reportingWindow = React.useMemo(
    () => reportingQueryParams(range, from, to),
    [range, from, to],
  );

  const overviewQuery = useQuery({
    queryKey: [
      "hq-analytics",
      "overview",
      range,
      from,
      to,
      division,
      project,
      category,
      status,
    ],
    queryFn: () =>
      api.get<OverviewPayload>(
        "/analytics/overview/",
        { query: overviewQueryParams(range, from, to, division, project, category, status) },
      ),
    enabled: allowed && filterState !== null && tab === "overview",
    placeholderData: keepPreviousData,
  });

  const reportingQuery = useQuery({
    queryKey: [
      "hq-analytics",
      "reporting",
      reportingWindow.range,
      reportingWindow.from ?? "",
      reportingWindow.to ?? "",
      division,
      project,
      category,
      status,
    ],
    queryFn: () =>
      api.get<ReportingPayload>("/analytics/reporting/", {
        query: {
          ...reportingWindow,
          division: division || undefined,
          project: project || undefined,
          category: category || undefined,
          status: status || undefined,
        },
      }),
    enabled: allowed && filterState !== null && tab === "reporting",
    placeholderData: keepPreviousData,
  });

  const projectsQuery = useQuery({
    queryKey: [
      "hq-analytics",
      "projects",
      range,
      from,
      to,
      division,
      project,
      category,
      status,
    ],
    queryFn: () =>
      api.get<ProjectsPayload>(
        "/analytics/projects/",
        { query: overviewQueryParams(range, from, to, division, project, category, status) },
      ),
    enabled: allowed && filterState !== null && tab === "projects",
    placeholderData: keepPreviousData,
  });

  const activeQuery =
    tab === "overview"
      ? overviewQuery
      : tab === "reporting"
        ? reportingQuery
        : projectsQuery;

  const generatedAt =
    activeQuery.data?.generated_at ?? overviewQuery.data?.generated_at;

  const setTab = (next: TabKey) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const setRangeParam = (next: RangeKey) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("range", next);
    params.delete("from");
    params.delete("to");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const refresh = () => {
    if (tab === "overview") void overviewQuery.refetch();
    else if (tab === "reporting") void reportingQuery.refetch();
    else void projectsQuery.refetch();
  };

  const handleExport = () => {
    const rows: unknown[][] = [];
    if (tab === "overview" && overviewQuery.data) {
      const payload = overviewQuery.data;
      rows.push([
        "Division",
        "Code",
        "Progress %",
        "Measurable projects",
        "Delayed projects",
        "Total projects",
        "Latest report",
      ]);
      payload.division_progress.forEach((row) =>
        rows.push([
          row.name,
          row.code,
          row.progress ?? "",
          row.measurable_projects,
          row.delayed_projects,
          row.total_projects,
          row.latest_report_date ?? "",
        ]),
      );
      rows.push([]);
      rows.push([
        "Severity",
        "Project",
        "Project name",
        "Division",
        "Issue",
        "Date",
        "Status",
        "Progress %",
      ]);
      payload.attention.forEach((item) =>
        rows.push([
          item.severity,
          item.project_code,
          item.project_name,
          `${item.division} (${item.division_code})`,
          item.issue,
          item.date ?? "",
          item.status,
          item.progress ?? "",
        ]),
      );
    } else if (tab === "reporting" && reportingQuery.data) {
      const payload = reportingQuery.data;
      rows.push([
        "Division",
        "Expected yesterday",
        "Submitted yesterday",
        "Pending",
        "Verified (range)",
        "Returned (range)",
      ]);
      payload.division_table.forEach((row) =>
        rows.push([
          row.name,
          row.code,
          row.expected_yesterday,
          row.submitted_yesterday,
          row.pending,
          row.verified_in_range,
          row.returned_in_range,
        ]),
      );
    } else if (tab === "projects" && projectsQuery.data) {
      const payload = projectsQuery.data;
      rows.push([
        "Division",
        "Code",
        "Completed",
        "In progress",
        "Overdue",
        "Planned",
        "On hold",
        "Cancelled",
      ]);
      payload.portfolio_by_division.forEach((row) =>
        rows.push([
          row.name,
          row.code,
          row.completed,
          row.in_progress,
          row.overdue,
          row.planned,
          row.on_hold,
          row.cancelled,
        ]),
      );
      rows.push([]);
      rows.push([
        "Category",
        "Total",
        "Active",
        "Completed",
        "Overdue",
        "Progress %",
      ]);
      payload.categories.forEach((item) =>
        rows.push([
          item.label,
          item.total,
          item.active,
          item.completed,
          item.overdue,
          item.progress ?? "",
        ]),
      );
    }

    if (rows.length === 0) return;
    downloadCsv(`hq-dashboard-${tab}-${from}-${to}.csv`, rows);
  };

  if (!allowed) {
    return (
      <div>
        <PageHeader title="Headquarters dashboard" />
        <Panel>
          <EmptyState
            title="Zonal access required"
            description="Your assignment does not include the zone-wide headquarters dashboard. Open your own dashboard to see the records you are authorised for."
            action={
              <Link
                href="/portal/dashboard"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover"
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
        title="Headquarters dashboard"
        subtitle="East Central Railway · Signal and Telecommunication"
        actions={
          <>
            {generatedAt ? (
              <span className="hidden text-[12px] text-muted-foreground sm:inline num">
                Updated {formatDateTime(generatedAt)}
              </span>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              aria-label="Refresh dashboard"
            >
              <RefreshCw
                className={cn("size-3.5", activeQuery.isFetching && "animate-spin")}
              />
              Refresh
            </Button>
          </>
        }
      />

      <nav
        aria-label="Dashboard sections"
        className="mb-5 flex items-center gap-6 border-b border-border"
      >
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            aria-current={tab === item.key ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 pb-2 text-[14px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              tab === item.key
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <DashboardFilters
        showDivision
        showProject
        showCategory
        showStatus
        showRange
        divisionOptions={divisionOptions}
        projectOptions={projectOptions}
        categoryOptions={categoryOptions}
        statusOptions={statusOptions}
        onExport={handleExport}
        onStateChange={setFilterState}
      />

      {tab === "overview" ? (
        <OverviewTab
          query={overviewQuery}
          activeRange={range}
          onRangeChange={setRangeParam}
        />
      ) : null}
      {tab === "reporting" ? <ReportingTab query={reportingQuery} /> : null}
      {tab === "projects" ? <ProjectsTab query={projectsQuery} /> : null}
    </div>
  );
}

export default function HeadquartersPage() {
  return (
    <React.Suspense fallback={<PageFallback />}>
      <HeadquartersDashboard />
    </React.Suspense>
  );
}
