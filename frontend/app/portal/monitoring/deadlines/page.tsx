"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { DeadlinesPayload, Option } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { MetricStrip, ProgressBar } from "@/components/shared/MetricStrip";
import { Toolbar, SelectControl, EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge, DelayBadge } from "@/components/shared/StatusBadge";

export default function DeadlinesPage() {
  const [division, setDivision] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [delayStatus, setDelayStatus] = React.useState("all");

  const { data: options } = useOptions();
  const { data: divisionsData } = useDivisions();

  const divisionOptions: Option[] = React.useMemo(
    () =>
      (divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    [divisionsData],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["deadlines", { division, category, delayStatus }],
    queryFn: () =>
      api.get<DeadlinesPayload>("/monitoring/deadlines/", {
        query: {
          division: division || undefined,
          category: category || undefined,
          delay_status: delayStatus,
        },
      }),
  });

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Deadlines and Delays" }]} />
        }
        title="Deadlines and Delays"
        subtitle="Projects and activities past their target dates, plus targets approaching"
        actions={
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
          >
            Refresh
          </button>
        }
      />

      <Toolbar>
        <SelectControl
          value={division}
          onChange={setDivision}
          options={divisionOptions}
          placeholder="All divisions"
          className="w-48"
          aria-label="Filter by division"
        />
        <SelectControl
          value={category}
          onChange={setCategory}
          options={options?.project_categories ?? []}
          placeholder="All categories"
          className="w-48"
          aria-label="Filter by category"
        />
        <SelectControl
          value={delayStatus}
          onChange={setDelayStatus}
          options={[
            { value: "all", label: "Overdue and upcoming" },
            { value: "overdue", label: "Overdue only" },
            { value: "upcoming", label: "Upcoming only" },
          ]}
          className="w-52"
          aria-label="Filter by delay status"
        />
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : isFetching ? "Updating…" : `Generated ${data ? formatDate(data.generated_at.slice(0, 10)) : ""}`}
        </span>
      </Toolbar>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-64 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      ) : isError || !data ? (
        <Panel>
          <EmptyState
            title="Could not load deadlines"
            description={(error as ApiError | Error)?.message}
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
      ) : (
        <>
          <MetricStrip
            className="mb-4"
            items={[
              {
                label: "Overdue projects",
                value: data.counts.overdue_projects,
                tone: data.counts.overdue_projects > 0 ? "critical" : "success",
                hint: "Past target date",
              },
              {
                label: "Upcoming projects",
                value: data.counts.upcoming_projects,
                tone: "info",
                hint: "Target within view",
              },
              {
                label: "Missing target date",
                value: data.counts.missing_target_date,
                tone: data.counts.missing_target_date > 0 ? "warning" : "default",
                hint: "No target set",
              },
              {
                label: "Overdue activities",
                value: data.counts.overdue_activities,
                tone: data.counts.overdue_activities > 0 ? "critical" : "success",
                hint: "Activity targets passed",
              },
            ]}
          />

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel
              title="Overdue projects"
              description="Target date passed and project not completed"
              actions={
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#b42318]">
                  <AlertTriangle className="size-3.5" /> {data.overdue_projects.length}
                </span>
              }
              flush
            >
              <TableShell className="border-0" maxHeight="360px">
                <DataTable headers={["Project", "Division", "Status", "Target", "Delay", "Progress"]} minWidth={760}>
                  {data.overdue_projects.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState title="No overdue projects" description="Every target date is still ahead." />
                      </td>
                    </tr>
                  ) : (
                    data.overdue_projects.map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link href={`/portal/projects/${row.id}`} className="font-medium text-primary hover:underline">
                            {row.project_code}
                          </Link>
                          <div className="max-w-56 truncate text-[11.5px] text-muted-foreground">{row.project_name}</div>
                        </td>
                        <TextCell className="text-muted-foreground">{row.division_code}</TextCell>
                        <TextCell>
                          <StatusBadge status={row.status} label={row.status_label} />
                        </TextCell>
                        <TextCell className="num text-muted-foreground">{formatDate(row.target_date)}</TextCell>
                        <TextCell>
                          <DelayBadge days={row.days_overdue} />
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

            <Panel
              title="Upcoming targets"
              description="Next 20 projects by target date"
              actions={
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#245b89]">
                  <Clock className="size-3.5" /> {data.upcoming_projects.length}
                </span>
              }
              flush
            >
              <TableShell className="border-0" maxHeight="360px">
                <DataTable headers={["Project", "Division", "Status", "Target", "In", "Progress"]} minWidth={760}>
                  {data.upcoming_projects.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState title="No upcoming targets in this filter" />
                      </td>
                    </tr>
                  ) : (
                    data.upcoming_projects.map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link href={`/portal/projects/${row.id}`} className="font-medium text-primary hover:underline">
                            {row.project_code}
                          </Link>
                          <div className="max-w-56 truncate text-[11.5px] text-muted-foreground">{row.project_name}</div>
                        </td>
                        <TextCell className="text-muted-foreground">{row.division_code}</TextCell>
                        <TextCell>
                          <StatusBadge status={row.status} label={row.status_label} />
                        </TextCell>
                        <TextCell className="num text-muted-foreground">{formatDate(row.target_date)}</TextCell>
                        <TextCell>
                          <DelayBadge days={-(row.days_remaining ?? 0)} />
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

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Panel title="Projects without a target date" description="Cannot be assessed for delay until a target is set" flush>
              <TableShell className="border-0" maxHeight="300px">
                <DataTable headers={["Project", "Division", "Status"]} minWidth={520}>
                  {data.missing_target_date.length === 0 ? (
                    <tr>
                      <td colSpan={3}>
                        <EmptyState title="All projects have a target date" />
                      </td>
                    </tr>
                  ) : (
                    data.missing_target_date.map((row) => (
                      <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link href={`/portal/projects/${row.id}`} className="font-medium text-primary hover:underline">
                            {row.project_code}
                          </Link>
                          <div className="max-w-56 truncate text-[11.5px] text-muted-foreground">{row.project_name}</div>
                        </td>
                        <TextCell className="text-muted-foreground">{row.division_code}</TextCell>
                        <TextCell>
                          <StatusBadge status={row.status} label={row.status_label} />
                        </TextCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <Panel title="Overdue activities" description="Activity targets passed with work remaining" flush>
              <TableShell className="border-0" maxHeight="300px">
                <DataTable headers={["Activity", "Project", "Target", "Delay", "Remaining", "Completion"]} minWidth={720}>
                  {data.overdue_activities.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState title="No overdue activities" />
                      </td>
                    </tr>
                  ) : (
                    data.overdue_activities.map((row) => (
                      <tr key={row.activity_id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <div className="font-medium">{row.activity_name}</div>
                          <div className="text-[11.5px] text-muted-foreground">{row.activity_code}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Link href={`/portal/projects/${row.project_id ?? ""}`} className="text-[12.5px] font-medium text-primary hover:underline">
                            {row.project_code}
                          </Link>
                        </td>
                        <TextCell className="num text-muted-foreground">{formatDate(row.target_date)}</TextCell>
                        <TextCell>
                          <DelayBadge days={row.days_overdue ?? 0} />
                        </TextCell>
                        <NumericCell className="text-[#b42318]">
                          {row.remaining_quantity} {row.unit}
                        </NumericCell>
                        <td className="w-28 px-3 py-2.5">
                          <ProgressBar value={row.completion_percent} showLabel />
                        </td>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
