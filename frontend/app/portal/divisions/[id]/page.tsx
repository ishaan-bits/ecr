"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { cn } from "cn";
import { api } from "@/lib/api/client";
import type { DashboardMetrics, DivisionDashboard, ProjectRow } from "@/lib/api/types";
import { useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { StatBoxes, type StatItem } from "@/components/shared/StatBox";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge, DelayBadge } from "@/components/shared/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ChartPanel,
  ChartEmptyState,
  ChartSkeleton,
  DeadlineTimeline,
  HorizontalBars,
  InteractiveDonut,
  ReportingHeatmap,
  TrendChart,
  type HeatCellState,
  type TimelineItem,
} from "@/components/charts";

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
}

interface AnalyticsOverview {
  trend: {
    label: string;
    points: { date: string; percent: number | null; verified_reports: number }[];
  };
}

interface AnalyticsReporting {
  coverage: {
    dates: string[];
    note: string;
    divisions: {
      id: number;
      name: string;
      code: string;
      cells: Record<
        string,
        {
          state: HeatCellState;
          expected: number;
          submitted: number;
          verified: number;
          returned: number;
          missing: number;
        }
      >;
    }[];
  };
  workflow: {
    waiting: {
      pending_total: number;
      over_24h: number;
      over_48h: number;
      oldest_hours: number | null;
      oldest_at: string | null;
    };
    in_range: { submitted: number; verified: number; returned: number };
  };
  sse_performance: {
    profile_id: number;
    name: string;
    employee_code: string;
    projects: number;
    submitted_in_range: number;
    verified_in_range: number;
    returned_in_range: number;
    pending: number;
    latest_submission: string | null;
  }[];
}

interface MilestoneRow {
  id: number;
  project_code: string;
  project_name: string;
  division_code: string;
  target_date: string | null;
  days_remaining: number | null;
  progress: number | null;
  status: string;
  status_label: string;
}

interface AnalyticsProjects {
  milestones: {
    overdue: MilestoneRow[];
    next_30: MilestoneRow[];
    missing_target: MilestoneRow[];
  };
  manpower: {
    trend: { date: string; total: number }[];
    by_division: { id: number; name: string; total: number }[];
    note: string;
  };
}

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "analytics", label: "Analytics" },
] as const;

const TREND_RANGES = ["7d", "30d", "90d"] as const;

const DONUT_LINK_KEYS = new Set(["in_progress", "planned", "completed", "on_hold", "cancelled"]);

/** Age of a submission: "6h" under 48h, otherwise "2d 4h"; amber past 24h, red past 48h. */
function waitingLabel(submittedAt: string | null): { text: string; className: string } {
  if (!submittedAt) return { text: "—", className: "text-muted-foreground" };
  const hours = (Date.now() - new Date(submittedAt).getTime()) / 3_600_000;
  if (hours <= 0) return { text: "0h", className: "" };
  const text =
    hours < 48
      ? `${Math.floor(hours)}h`
      : `${Math.floor(hours / 24)}d ${Math.floor(hours % 24)}h`;
  const className =
    hours > 48 ? "font-medium text-[#c43d43]" : hours > 24 ? "text-[#a66b12]" : "";
  return { text, className };
}

function DivisionDetailPageInner() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [sseFilter, setSseFilter] = React.useState("");
  const [order, setOrder] = React.useState<"oldest" | "newest">("oldest");
  const [trendRange, setTrendRange] = React.useState<string>("30d");
  const { can } = useAuth();
  const { data: options } = useOptions();

  const tab = searchParams.get("tab") === "analytics" ? "analytics" : "overview";

  const setTab = (next: (typeof TABS)[number]["key"]) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (next === "overview") nextParams.delete("tab");
    else nextParams.set("tab", next);
    const query = nextParams.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["division-dashboard", id, category, status],
    queryFn: () =>
      api.get<DivisionDashboardPayload>(`/divisions/${id}/dashboard/`, {
        query: { category: category || undefined, status: status || undefined },
      }),
    enabled: Boolean(id),
  });

  const reportingQuery = useQuery({
    queryKey: ["division-reporting-analytics", id],
    queryFn: () =>
      api.get<AnalyticsReporting>("/analytics/reporting/", {
        query: { range: "30d", division: id },
      }),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });

  const overviewQuery = useQuery({
    queryKey: ["division-overview-analytics", id, trendRange],
    queryFn: () =>
      api.get<AnalyticsOverview>("/analytics/overview/", {
        query: { range: trendRange, division: id },
      }),
    enabled: Boolean(id) && tab === "analytics",
    placeholderData: keepPreviousData,
  });

  const projectsAnalyticsQuery = useQuery({
    queryKey: ["division-projects-analytics", id],
    queryFn: () =>
      api.get<AnalyticsProjects>("/analytics/projects/", {
        query: { range: "30d", division: id },
      }),
    enabled: Boolean(id) && tab === "analytics",
    placeholderData: keepPreviousData,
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
  const reporting = reportingQuery.data;
  const overviewAnalytics = overviewQuery.data;
  const projectsAnalytics = projectsAnalyticsQuery.data;

  const sseOptions = Array.from(
    new Set(
      data.pending_review
        .map((row) => row.submitted_by)
        .filter((name): name is string => Boolean(name)),
    ),
  )
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ value: name, label: name }));

  const pendingRows = data.pending_review
    .filter((row) => !sseFilter || row.submitted_by === sseFilter)
    .sort((a, b) => {
      const at = a.submitted_at ? new Date(a.submitted_at).getTime() : null;
      const bt = b.submitted_at ? new Date(b.submitted_at).getTime() : null;
      if (at === null && bt === null) return 0;
      if (at === null) return 1;
      if (bt === null) return -1;
      return order === "oldest" ? at - bt : bt - at;
    })
    .slice(0, 10);

  const statItems: StatItem[] = [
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
  ];
  if (reporting) {
    statItems.push({
      label: "Verified (range)",
      value: formatNumber(reporting.workflow.in_range.verified),
      tone: "success",
      hint: "last 30 days",
    });
  }
  statItems.push({
    label: "Reports pending",
    value: formatNumber(data.metrics.reports_pending),
    hint: `${data.metrics.reports_submitted} of ${data.metrics.reports_expected} submitted`,
    tone: data.metrics.reports_pending > 0 ? "warning" : "success",
    href: `/portal/reports/daily?division=${division.id}`,
  });

  const performanceBars = [...data.projects]
    .sort((a, b) => (b.indicative_progress ?? -1) - (a.indicative_progress ?? -1))
    .slice(0, 10)
    .map((project) => ({
      key: project.project_code,
      label: project.project_name,
      value: project.indicative_progress ?? 0,
      meta: `Target ${formatDate(project.target_date)}${project.is_overdue ? " · overdue" : ""}`,
      href: `/portal/projects/${project.id}`,
    }));
  const hasProgressData = data.projects.some((project) => project.indicative_progress !== null);

  const waiting = reporting?.workflow.waiting;
  const inRange = reporting?.workflow.in_range;
  const analyticsStatItems: StatItem[] = [
    {
      label: "Pending now",
      value: waiting ? formatNumber(waiting.pending_total) : "—",
      tone: (waiting?.pending_total ?? 0) > 0 ? "warning" : "neutral",
      href: "/portal/reports/review",
    },
    {
      label: "Waiting > 48h",
      value: waiting ? formatNumber(waiting.over_48h) : "—",
      tone: (waiting?.over_48h ?? 0) > 0 ? "critical" : "neutral",
    },
    {
      label: "Verified (range)",
      value: inRange ? formatNumber(inRange.verified) : "—",
      tone: "success",
    },
    {
      label: "Returned (range)",
      value: inRange ? formatNumber(inRange.returned) : "—",
      tone: (inRange?.returned ?? 0) > 0 ? "warning" : "neutral",
    },
  ];

  const trendPoints = (overviewAnalytics?.trend.points ?? []).map((point) => ({
    date: point.date,
    series: { verified: point.percent },
  }));
  const manpowerPoints = (projectsAnalytics?.manpower.trend ?? []).map((point) => ({
    date: point.date,
    series: { manpower: point.total },
  }));

  const timelineItems: TimelineItem[] = (
    projectsAnalytics
      ? [...projectsAnalytics.milestones.overdue, ...projectsAnalytics.milestones.next_30]
      : []
  )
    .filter((row) => row.target_date !== null && row.days_remaining !== null)
    .sort((a, b) => (a.days_remaining ?? 0) - (b.days_remaining ?? 0))
    .slice(0, 8)
    .map((row) => ({
      id: String(row.id),
      label: row.project_name,
      sublabel: `${row.project_code} · ${row.division_code}`,
      date: row.target_date as string,
      days_remaining: row.days_remaining as number,
      progress: row.progress,
      status: row.status,
    }));

  const coverageRows = (reporting?.coverage.divisions ?? []).map((row) => ({
    id: String(row.id),
    name: row.name,
    code: row.code,
    cells: row.cells,
  }));

  const sseRows = reporting?.sse_performance ?? [];

  const delayedRows = (
    projectsAnalytics
      ? [...projectsAnalytics.milestones.overdue, ...projectsAnalytics.milestones.next_30]
      : []
  ).slice(0, 10);

  const openDaily = (date: string) =>
    router.push(`/portal/reports/daily?date_from=${date}&date_to=${date}&division=${division.id}`);

  const handleDonutClick = (key: string) => {
    if (key === "overdue") {
      router.push(`/portal/projects?division=${division.id}&overdue=1`);
    } else if (DONUT_LINK_KEYS.has(key)) {
      router.push(`/portal/projects?division=${division.id}&status=${key}`);
    }
  };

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

      <div className="mb-5 flex items-center gap-4 border-b border-border">
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 pb-2 pt-1 text-[13.5px] font-medium transition-colors duration-150",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "analytics" ? (
        <div className="space-y-4">
          <StatBoxes items={analyticsStatItems} />

          <ChartPanel
            title="Verified progress trend"
            subtitle={overviewAnalytics?.trend.label}
            actions={
              <div className="inline-flex h-8 overflow-hidden rounded-md border border-border">
                {TREND_RANGES.map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setTrendRange(range)}
                    aria-pressed={trendRange === range}
                    className={cn(
                      "px-2.5 text-[12px] font-medium transition-colors duration-150",
                      trendRange === range
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {range}
                  </button>
                ))}
              </div>
            }
          >
            {overviewQuery.isPending ? (
              <ChartSkeleton />
            ) : overviewQuery.isError ? (
              <ChartEmptyState text="Trend unavailable for this range." />
            ) : (
              <TrendChart
                points={trendPoints}
                seriesOrder={[{ key: "verified", label: "Verified progress", color: "#2b6cb0" }]}
                yUnit="%"
                onPointClick={openDaily}
              />
            )}
          </ChartPanel>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartPanel title="Reported manpower" subtitle={projectsAnalytics?.manpower.note}>
              {projectsAnalyticsQuery.isPending ? (
                <ChartSkeleton />
              ) : projectsAnalyticsQuery.isError ? (
                <ChartEmptyState text="Manpower data unavailable." />
              ) : (
                <TrendChart
                  points={manpowerPoints}
                  seriesOrder={[{ key: "manpower", label: "Manpower", color: "#147d79" }]}
                  yUnit=" persons"
                />
              )}
            </ChartPanel>

            <ChartPanel
              title="Upcoming milestones"
              subtitle="Overdue and due within the next 30 days"
            >
              {projectsAnalyticsQuery.isPending ? (
                <ChartSkeleton rows={3} />
              ) : (
                <DeadlineTimeline
                  items={timelineItems}
                  onOpen={(projectId) => router.push(`/portal/projects/${projectId}`)}
                />
              )}
            </ChartPanel>
          </div>

          <ChartPanel title="Reporting coverage (division)" subtitle={reporting?.coverage.note}>
            {reportingQuery.isPending ? (
              <ChartSkeleton rows={3} />
            ) : reportingQuery.isError ? (
              <ChartEmptyState text="Coverage data unavailable." />
            ) : (
              <ReportingHeatmap
                dates={reporting?.coverage.dates ?? []}
                rows={coverageRows}
                onCellClick={(_rowId, date) => openDaily(date)}
              />
            )}
          </ChartPanel>

          {sseRows.length > 0 ? (
            <ChartPanel
              title="SSE reporting activity"
              subtitle="Counts by submitting engineer · one report per project and date"
            >
              <TableShell className="border-0">
                <DataTable
                  headers={[
                    "Engineer",
                    "Projects",
                    "Submitted",
                    "Verified",
                    "Returned",
                    "Pending",
                    "Latest submission",
                  ]}
                  minWidth={880}
                  compact
                >
                  {sseRows.map((row) => (
                    <tr
                      key={row.profile_id}
                      className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                    >
                      <td className="px-3 py-2.5 pl-4">
                        <div className="font-medium text-foreground">{row.name}</div>
                        <div className="num text-[11.5px] text-muted-foreground">
                          {row.employee_code}
                        </div>
                      </td>
                      <TextCell className="num">{formatNumber(row.projects)}</TextCell>
                      <TextCell className="num">{formatNumber(row.submitted_in_range)}</TextCell>
                      <TextCell className="num">{formatNumber(row.verified_in_range)}</TextCell>
                      <TextCell className="num">{formatNumber(row.returned_in_range)}</TextCell>
                      <TextCell className="num">{formatNumber(row.pending)}</TextCell>
                      <TextCell className="num text-muted-foreground">
                        {formatDate(row.latest_submission)}
                      </TextCell>
                    </tr>
                  ))}
                </DataTable>
              </TableShell>
            </ChartPanel>
          ) : null}

          <ChartPanel
            title="Delayed & approaching"
            subtitle="Overdue projects and those nearing their target date"
          >
            {projectsAnalyticsQuery.isPending ? (
              <ChartSkeleton rows={4} />
            ) : delayedRows.length === 0 ? (
              <ChartEmptyState text="No overdue or approaching deadlines." />
            ) : (
              <TableShell className="border-0">
                <DataTable headers={["Project", "Target", "Days", "Progress"]} minWidth={640} compact>
                  {delayedRows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                    >
                      <td className="px-3 py-2.5 pl-4">
                        <Link
                          href={`/portal/projects/${row.id}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {row.project_code}
                        </Link>
                        <div className="text-[12px] text-muted-foreground">{row.project_name}</div>
                      </td>
                      <TextCell className="num whitespace-nowrap text-muted-foreground">
                        {formatDate(row.target_date)}
                      </TextCell>
                      <TextCell>
                        <DelayBadge days={row.days_remaining !== null ? -row.days_remaining : 0} />
                      </TextCell>
                      <td className="w-44 px-3 py-2.5">
                        <ProgressBar
                          value={row.progress}
                          overdue={row.days_remaining !== null && row.days_remaining < 0}
                        />
                      </td>
                    </tr>
                  ))}
                </DataTable>
              </TableShell>
            )}
          </ChartPanel>
        </div>
      ) : (
        <>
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

          <StatBoxes items={statItems} />

          {can("dpr.verify") && (
            <Panel
              className="mb-4"
              title="Reports awaiting review"
              description={
                order === "oldest" ? "Oldest submissions first" : "Newest submissions first"
              }
              actions={
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <SelectControl
                    value={sseFilter}
                    onChange={setSseFilter}
                    options={sseOptions}
                    placeholder="All SSEs"
                    className="h-8 w-40 cursor-pointer text-[12.5px]"
                    aria-label="Filter by submitting SSE"
                  />
                  <div className="inline-flex h-8 overflow-hidden rounded-md border border-border">
                    {(["oldest", "newest"] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setOrder(key)}
                        aria-pressed={order === key}
                        className={cn(
                          "px-2.5 text-[12px] font-medium transition-colors duration-150",
                          order === key
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {key === "oldest" ? "Oldest first" : "Newest first"}
                      </button>
                    ))}
                  </div>
                  {data.pending_review.length > 10 ? (
                    <Link
                      href="/portal/reports?tab=pending"
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                    >
                      View all <ArrowRight className="size-3.5" />
                    </Link>
                  ) : null}
                </div>
              }
              flush
            >
              <TableShell className="border-0" maxHeight="420px">
                <DataTable
                  headers={[
                    "Project",
                    "Submitted by",
                    "Reporting date",
                    "Submitted at",
                    "Waiting",
                    "Status",
                    "Action",
                  ]}
                  minWidth={1040}
                >
                  {pendingRows.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        <EmptyState
                          title="Nothing to review"
                          description="Every submitted report in this division has been verified."
                        />
                      </td>
                    </tr>
                  ) : (
                    pendingRows.map((row) => {
                      const entryHref = `/portal/reports/daily/entry?project=${row.project_id}&date=${row.reporting_date}`;
                      const wait = waitingLabel(row.submitted_at);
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
                          <TextCell className="whitespace-nowrap">
                            <span className={cn("num text-[13px]", wait.className)}>{wait.text}</span>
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

          <div className="mb-4 grid gap-4 xl:grid-cols-2">
            <ChartPanel
              title="Project performance"
              subtitle="Verified indicative completion"
            >
              {!hasProgressData ? (
                <ChartEmptyState text="No progress data for these projects." />
              ) : (
                <HorizontalBars
                  data={performanceBars}
                  unitLabel="%"
                  valueFormatter={(value) => (value === 0 ? "—" : `${value}%`)}
                />
              )}
            </ChartPanel>
            <ChartPanel title="Division project status">
              <InteractiveDonut
                data={data.status_distribution.map((item) => ({
                  key: item.status,
                  label: item.label,
                  count: item.count,
                }))}
                total={data.projects.length}
                centerLabel="projects"
                onSegmentClick={handleDonutClick}
              />
            </ChartPanel>
          </div>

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

          <Panel
            className="mb-4"
            title="Recent verified reports"
            description="Latest verified daily progress in this division"
            actions={
              <Link
                href={`/portal/reports/daily?division=${division.id}&status=verified`}
                className="text-[12.5px] font-medium text-primary hover:underline"
              >
                View all
              </Link>
            }
            flush
          >
            <TableShell className="border-0">
              <DataTable headers={["Reporting date", "Project", "Entries", "Status"]}>
                {data.recent_reports.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState
                        title="No verified reports yet"
                        description="Reports verified by the Deputy CSTE appear here."
                      />
                    </td>
                  </tr>
                ) : (
                  data.recent_reports.map((report) => (
                    <tr
                      key={report.id}
                      className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                    >
                      <TextCell className="num whitespace-nowrap">
                        {formatDate(report.reporting_date)}
                      </TextCell>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/portal/reports/daily/entry?project=${report.project_id}&date=${report.reporting_date}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {report.project_code}
                        </Link>
                        <div className="text-[12px] text-muted-foreground">
                          {report.project_name}
                        </div>
                      </td>
                      <NumericCell>{report.entry_count}</NumericCell>
                      <TextCell>
                        <StatusBadge status={report.status} label={report.status_label} />
                      </TextCell>
                    </tr>
                  ))
                )}
              </DataTable>
            </TableShell>
          </Panel>
        </>
      )}
    </div>
  );
}

export default function DivisionDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-14 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-64 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      }
    >
      <DivisionDetailPageInner />
    </React.Suspense>
  );
}
