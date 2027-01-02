"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, RefreshCw } from "lucide-react";
import { cn } from "cn";
import { useDivisions, useHeadquartersDashboard, useOptions } from "@/lib/hooks";
import { formatDate, formatNumber, formatDateTime } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { StatBoxes } from "@/components/shared/StatBox";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import type { DashboardMetrics, HeadquartersDashboard, Option } from "@/lib/api/types";

type HeadquartersDashboardPayload = Omit<HeadquartersDashboard, "metrics"> & {
  metrics: DashboardMetrics & { pending_verification: number };
};

export default function HeadquartersDashboardPage() {
  const router = useRouter();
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

  const dashboard = data as HeadquartersDashboardPayload | undefined;

  if (!allowed) {
    return (
      <div>
        <PageHeader
          title="Headquarters dashboard"
        />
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
        subtitle={
          <>
            East Central Railway · Signal and Telecommunication
            <br className="hidden sm:block" /> Hajipur
          </>
        }
        actions={
          <>
            {dashboard ? (
              <span className="hidden text-[12px] text-muted-foreground sm:inline num">
                Updated {formatDateTime(dashboard.generated_at)}
              </span>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
              Refresh
            </Button>
            {can("weekly.export") && (
              <Link
                href="/portal/reports?tab=weekly"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Export report
              </Link>
            )}
          </>
        }
      />

      <Toolbar>
        <div className="flex flex-col gap-1">
          <label htmlFor="hq-division" className="text-[12px] font-medium text-[#495869]">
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
          <label htmlFor="hq-category" className="text-[12px] font-medium text-[#495869]">
            Category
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
          <label htmlFor="hq-status" className="text-[12px] font-medium text-[#495869]">
            Status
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
            className="h-10 rounded-md px-2.5 text-[13px] text-muted-foreground transition-colors duration-150 hover:text-foreground hover:underline"
          >
            Reset filters
          </button>
        )}
      </Toolbar>

      {isError ? (
        <Panel>
          <EmptyState
            title="Could not load the dashboard"
            description={(error as Error)?.message ?? "Unexpected error."}
            action={
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        </Panel>
      ) : null}

      {dashboard ? (
        <>
          <StatBoxes
            items={[
              {
                label: "Total projects",
                value: formatNumber(dashboard.metrics.total_projects),
                href: "/portal/projects",
              },
              {
                label: "Active",
                value: formatNumber(dashboard.metrics.active_projects),
                tone: "info",
                href: "/portal/projects?status=in_progress",
              },
              {
                label: "Completed",
                value: formatNumber(dashboard.metrics.completed_projects),
                tone: "success",
                href: "/portal/projects?status=completed",
              },
              {
                label: "Delayed",
                value: formatNumber(dashboard.metrics.delayed_projects),
                tone: dashboard.metrics.delayed_projects > 0 ? "critical" : "neutral",
                hint: "Target date passed",
                href: "/portal/projects?overdue=1",
              },
              {
                label: "Pending verification",
                value: formatNumber(dashboard.metrics.pending_verification),
                tone: dashboard.metrics.pending_verification > 0 ? "info" : "neutral",
                hint: "awaiting Deputy CSTE",
              },
            ]}
          />

          <div className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel
              title="Division performance"
              description="Five divisions · click a row to open its dashboard"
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
                    "Progress",
                    "Latest verified DPR",
                  ]}
                >
                  {isLoading ? (
                    <LoadingRows columns={7} rows={5} />
                  ) : dashboard.divisions.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        <EmptyState title="No divisions match the current filters" />
                      </td>
                    </tr>
                  ) : (
                    dashboard.divisions.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => router.push(`/portal/divisions/${row.id}`)}
                        className="cursor-pointer border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                      >
                        <td className="py-2.5 pl-4 pr-3">
                          <span className="font-medium text-foreground">{row.name}</span>
                          <span className="ml-2 text-[11.5px] text-muted-foreground">
                            {row.code}
                          </span>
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
                          <ProgressBar value={row.indicative_progress} showLabel overdue={row.delayed_projects > 0} />
                        </td>
                        <TextCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(row.latest_report_date)}
                        </TextCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <Panel
              title="Needs attention"
              description="Overdue targets, held work and near-term completions"
              actions={
                <Link
                  href="/portal/monitoring/deadlines"
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                >
                  View all <ArrowRight className="size-3.5" />
                </Link>
              }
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
                    dashboard.attention.slice(0, 5).map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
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
                        <TextCell className="num text-muted-foreground whitespace-nowrap">{formatDate(row.target_date)}</TextCell>
                        <td className="w-28 px-3 py-2.5">
                          <ProgressBar value={row.indicative_progress} showLabel overdue={row.reason.includes("passed")} onHold={row.status === "on_hold"} />
                        </td>
                        <TextCell>
                          <span
                            className={
                              row.reason.includes("passed")
                                ? "text-[#b42318]"
                                : row.reason.includes("hold")
                                  ? "text-[#996515]"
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
          </div>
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
