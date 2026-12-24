"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Option, ProjectActivity } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate, formatNumber } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ProgressBar } from "@/components/shared/MetricStrip";

export default function ActivitiesPage() {
  const [search, setSearch] = React.useState("");
  const [division, setDivision] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [active, setActive] = React.useState("");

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
    queryKey: ["activities", { active }],
    queryFn: () =>
      api.get<ProjectActivity[]>("/activities/", {
        query: { is_active: active || undefined },
      }),
  });

  const all = React.useMemo(() => data ?? [], [data]);
  const rows = React.useMemo(() => {
    let list = all;
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      list = list.filter(
        (row) =>
          row.activity_code.toLowerCase().includes(needle) ||
          row.activity_name.toLowerCase().includes(needle) ||
          (row.project_code ?? "").toLowerCase().includes(needle) ||
          (row.project_name ?? "").toLowerCase().includes(needle),
      );
    }
    if (division) {
      const divisionName = divisionOptions.find((option) => option.value === division)?.label;
      list = list.filter((row) => row.division_name === divisionName);
    }
    if (status) list = list.filter((row) => row.status === status);
    return list;
  }, [all, search, division, status, divisionOptions]);

  const hasFilters = Boolean(search || division || status || active);

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Project Activities" }]} />
        }
        title="Project Activities"
        subtitle="Zone-wide list of measurable work items with scope, opening balance and completion"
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
        <div className="relative min-w-56 flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a97a4]" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search activity code or name…"
            aria-label="Search activities"
            className="h-8 w-full rounded-[3px] border border-input bg-white pl-8 pr-2.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
          />
        </div>
        <SelectControl
          value={division}
          onChange={setDivision}
          options={divisionOptions}
          placeholder="All divisions"
          className="w-44"
          aria-label="Filter by division"
        />
        <SelectControl
          value={status}
          onChange={setStatus}
          options={options?.activity_statuses ?? []}
          placeholder="All statuses"
          className="w-40"
          aria-label="Filter by activity status"
        />
        <SelectControl
          value={active}
          onChange={setActive}
          options={[
            { value: "1", label: "Active only" },
            { value: "0", label: "Inactive only" },
          ]}
          placeholder="Active and inactive"
          className="w-40"
          aria-label="Filter by active flag"
        />
        {hasFilters ? (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDivision("");
              setStatus("");
              setActive("");
            }}
            className="mb-0.5 h-8 rounded-[3px] px-2.5 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
          >
            Clear
          </button>
        ) : null}
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : `${rows.length} activit${rows.length === 1 ? "y" : "ies"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell>
          <DataTable
            headers={["Activity", "Project", "Division", "Unit", "Total scope", "Opening", "Cumulative", "Remaining", "Completion", "Target", "Status"]}
            minWidth={1180}
          >
            {isLoading ? (
              <LoadingRows columns={11} rows={8} />
            ) : isError ? (
              <tr>
                <td colSpan={11}>
                  <EmptyState
                    title="Could not load activities"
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
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={11}>
                  <EmptyState
                    title={hasFilters ? "No activities match these filters" : "No activities yet"}
                    description={hasFilters ? "Adjust or clear the filters." : "Activities are added on each project's page."}
                  />
                </td>
              </tr>
            ) : (
              rows.map((activity) => (
                <tr key={activity.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <td className="px-3 py-2.5 pl-4">
                    <div className="font-medium">{activity.activity_name}</div>
                    <div className="text-[11.5px] text-muted-foreground">{activity.activity_code}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <Link href={`/portal/projects/${activity.project}`} className="text-[12.5px] font-medium text-primary underline-offset-2 hover:underline">
                      {activity.project_code}
                    </Link>
                    <div className="max-w-52 truncate text-[11.5px] text-muted-foreground">
                      {activity.project_name}
                    </div>
                  </td>
                  <TextCell className="text-muted-foreground">{activity.division_name}</TextCell>
                  <TextCell className="text-muted-foreground">{activity.unit_symbol}</TextCell>
                  <NumericCell>{formatNumber(activity.total_quantity)}</NumericCell>
                  <NumericCell className="text-muted-foreground">{formatNumber(activity.opening_completed)}</NumericCell>
                  <NumericCell className="font-medium">{formatNumber(activity.cumulative_completed)}</NumericCell>
                  <NumericCell className={activity.remaining_quantity < 0 ? "text-[#b42318]" : ""}>
                    {formatNumber(activity.remaining_quantity)}
                  </NumericCell>
                  <td className="w-32 px-3 py-2.5">
                    <ProgressBar value={activity.completion_percent} showLabel />
                  </td>
                  <TextCell className="num text-muted-foreground">{formatDate(activity.target_date)}</TextCell>
                  <TextCell>
                    <StatusBadge status={activity.status} />
                    {activity.overdue ? (
                      <span className="ml-1.5 text-[11.5px] font-medium text-[#b42318]">overdue</span>
                    ) : null}
                  </TextCell>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
        {rows.length > 0 && rows[0] ? (
          <div className="border-t border-border px-4 py-2 text-[11.5px] text-muted-foreground">
            Completion = cumulative ÷ total planned scope. Opening balance is work completed before
            digital reporting began.{" "}
            <Link href="/portal/projects" className="font-medium text-primary hover:underline">
              Open a project to manage its activities <ArrowRight className="inline size-3" />
            </Link>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
