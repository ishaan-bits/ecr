"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, ApiError } from "@/lib/api/client";
import type { ManpowerPayload, Option } from "@/lib/api/types";
import { useDivisions } from "@/lib/hooks";
import { formatDate, formatNumber } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { MetricStrip } from "@/components/shared/MetricStrip";
import { Toolbar, SelectControl, EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";

export default function ManpowerPage() {
  const [division, setDivision] = React.useState("");
  const [days, setDays] = React.useState("14");

  const { data: divisionsData } = useDivisions();

  const divisionOptions: Option[] = React.useMemo(
    () =>
      (divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    [divisionsData],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["manpower", { division, days }],
    queryFn: () =>
      api.get<ManpowerPayload>("/monitoring/manpower/", {
        query: { division: division || undefined, days },
      }),
  });

  const chartData = React.useMemo(
    () =>
      (data?.daily_totals ?? [])
        .slice()
        .reverse()
        .map((row) => ({
          date: formatDate(row.date).slice(0, 6),
          manpower: row.manpower,
        })),
    [data],
  );

  const totalDeployments = React.useMemo(
    () => (data?.projects ?? []).reduce((sum, row) => sum + row.total_activity_deployments, 0),
    [data],
  );

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Manpower" }]} />
        }
        title="Manpower"
        subtitle="Activity-level manpower deployments reported in daily progress entries"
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
          value={days}
          onChange={setDays}
          options={[
            { value: "7", label: "Last 7 days" },
            { value: "14", label: "Last 14 days" },
            { value: "30", label: "Last 30 days" },
            { value: "90", label: "Last 90 days" },
          ]}
          className="w-40"
          aria-label="Select window"
        />
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : isFetching ? "Updating…" : `${data?.projects.length ?? 0} projects reporting`}
        </span>
      </Toolbar>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-72 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      ) : isError || !data ? (
        <Panel>
          <EmptyState
            title="Could not load manpower data"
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
                label: "Reporting window",
                value: `${data.window_days} days`,
                hint: "Daily entries included",
              },
              {
                label: "Total deployments",
                value: formatNumber(totalDeployments),
                hint: "Sum of activity manpower",
              },
              {
                label: "Projects reporting",
                value: data.projects.length,
                hint: "With manpower entries",
              },
              {
                label: "Latest day total",
                value: data.daily_totals[0] ? formatNumber(data.daily_totals[0].manpower) : "—",
                hint: data.daily_totals[0] ? formatDate(data.daily_totals[0].date) : "no data",
                tone: "info",
              },
            ]}
          />

          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel title="Daily manpower trend" description="Total activity-level manpower reported per day">
              {chartData.length === 0 ? (
                <EmptyState title="No manpower entries in this window" description="Manpower is captured on the daily entry sheet." />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e6eaee" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11, fill: "#5b6b7a" }}
                        tickLine={false}
                        axisLine={{ stroke: "#dde3e9" }}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#5b6b7a" }}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                      />
                      <Tooltip
                        cursor={{ fill: "#f2f6fa" }}
                        contentStyle={{
                          fontSize: 12,
                          borderRadius: 4,
                          border: "1px solid #dde3e9",
                          boxShadow: "0 4px 12px rgba(20,38,56,0.12)",
                        }}
                        formatter={(value) => [formatNumber(Number(value)), "Manpower"]}
                        labelFormatter={(label) => `Date: ${label}`}
                      />
                      <Bar dataKey="manpower" fill="#245b89" radius={[2, 2, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <p className="mt-2 border-t border-border pt-2 text-[11.5px] leading-4 text-muted-foreground">
                {data.note}
              </p>
            </Panel>

            <Panel title="By project" description={`Deployments over the last ${data.window_days} days`} flush>
              <TableShell className="border-0" maxHeight="400px">
                <DataTable headers={["Project", "Days", "Deployments", "Latest"]}>
                  {data.projects.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <EmptyState title="No projects with manpower entries" />
                      </td>
                    </tr>
                  ) : (
                    data.projects.map((row) => (
                      <tr key={row.project_id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                        <td className="px-3 py-2.5 pl-4">
                          <Link href={`/portal/projects/${row.project_id}`} className="font-medium text-primary hover:underline">
                            {row.project_code}
                          </Link>
                          <div className="max-w-44 truncate text-[11.5px] text-muted-foreground">{row.project_name}</div>
                        </td>
                        <NumericCell className="text-muted-foreground">{row.days}</NumericCell>
                        <NumericCell className="font-medium">{formatNumber(row.total_activity_deployments)}</NumericCell>
                        <TextCell className="num text-muted-foreground">{row.latest_date ? formatDate(row.latest_date) : "—"}</TextCell>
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
