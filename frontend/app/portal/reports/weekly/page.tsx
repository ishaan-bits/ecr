"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Option, Project, WeeklyReportPayload } from "@/lib/api/types";
import { useDivisions } from "@/lib/hooks";
import { formatDate, formatNumber, formatPercent } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Field, SelectControl, TextInput, EmptyState } from "@/components/shared/Controls";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";

function defaultWeekStart(): string {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday
  const offset = day === 0 ? 6 : day - 1; // Monday start
  const monday = new Date(now);
  monday.setDate(now.getDate() - offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00`);
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function WeeklyPageInner() {
  const { can, session } = useAuth();
  const searchParams = useSearchParams();
  const [projectId, setProjectId] = React.useState(searchParams.get("project") ?? String(session?.workspace?.project_id ?? ""));
  const [division, setDivision] = React.useState(searchParams.get("division") ?? String(session?.workspace?.division_id ?? ""));
  const [start, setStart] = React.useState(searchParams.get("start") ?? defaultWeekStart());
  const [end, setEnd] = React.useState(searchParams.get("end") ?? addDays(defaultWeekStart(), 6));
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);

  const { data: divisionsData } = useDivisions();
  const { data: projects, isLoading: projectsLoading } = useQuery({
    queryKey: ["projects", { division }],
    queryFn: () =>
      api.get<Project[]>("/projects/", { query: { division: division || undefined, limit: 300 } }),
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
      (projects ?? []).map((row) => ({
        value: String(row.id),
        label: `${row.project_code} — ${row.project_name}`,
      })),
    [projects],
  );

  const query = React.useMemo(
    () => ({ project: projectId || undefined, start, end }),
    [projectId, start, end],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["weekly-report", query],
    queryFn: () => api.get<WeeklyReportPayload>("/reports/weekly/", { query }),
    enabled: Boolean(projectId),
  });

  const exportReport = async () => {
    if (!projectId) return;
    setExporting(true);
    setExportError(null);
    try {
      const code = data?.project.project_code ?? "weekly-report";
      await api.download(
        "/reports/weekly/export/",
        `${code}_weekly_${start}_to_${end}.xlsx`,
        { project: projectId, start, end },
      );
    } catch (err) {
      setExportError(err instanceof ApiError ? err.detail : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const dates = data?.period.dates ?? [];

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Management Portal", href: "/portal/dashboard" },
              { label: "Weekly Progress Reports" },
            ]}
          />
        }
        title="Weekly Progress Reports"
        subtitle="Consolidates daily entries for any period, with opening balance, daily columns, totals and completion"
        actions={
          <>
            {can("excel_import.upload") && (
              <Link
                href="/portal/reports/excel"
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
              >
                <FileSpreadsheet className="size-3.5" /> Upload Excel
              </Link>
            )}
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={!projectId}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
            </button>
            {can("weekly.export") && <Button type="button" className="h-8" disabled={!projectId || exporting} onClick={() => void exportReport()}>
              {exporting ? (
                <span className="inline-flex items-center gap-1.5">
                  <Download className="size-3.5 animate-pulse" /> Preparing…
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="size-3.5" /> Export Excel
                </span>
              )}
            </Button>}
          </>
        }
      />

      <Panel className="mb-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <Field label="Division" htmlFor="wr-division">
            <SelectControl
              id="wr-division"
              value={division}
              onChange={(value) => {
                setDivision(value);
                setProjectId("");
              }}
              options={divisionOptions}
              placeholder="All divisions"
            />
          </Field>
          <Field label="Project" htmlFor="wr-project" className="xl:col-span-2">
            <SelectControl
              id="wr-project"
              value={projectId}
              onChange={setProjectId}
              options={projectOptions}
              placeholder={projectsLoading ? "Loading projects…" : "Select a project…"}
            />
          </Field>
          <Field label="Period start" htmlFor="wr-start">
            <TextInput id="wr-start" type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
          <Field label="Period end" htmlFor="wr-end">
            <TextInput id="wr-end" type="date" value={end} min={start} onChange={(event) => setEnd(event.target.value)} />
          </Field>
        </div>
        {exportError ? (
          <p className="mt-3 rounded-[3px] border border-[#f0c9c4] bg-[#fbeae8] px-3 py-2 text-[12.5px] text-[#8f1d14]">
            {exportError}
          </p>
        ) : null}
        {!projectId ? (
          <p className="mt-3 text-[12.5px] text-muted-foreground">
            Select a project to generate the weekly report preview.
          </p>
        ) : null}
      </Panel>

      {!projectId ? (
        <Panel>
          <EmptyState
            title="No project selected"
            description="Weekly reports are generated per project for a chosen reporting period."
          />
        </Panel>
      ) : isLoading ? (
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-72 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      ) : isError || !data ? (
        <Panel>
          <EmptyState
            title="Could not generate the weekly report"
            description={(error as Error)?.message}
            action={
              <Button type="button" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        </Panel>
      ) : (
        <>
          <Panel className="mb-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/portal/projects/${data.project.id}`} className="text-[15px] font-semibold text-primary hover:underline">
                    {data.project.project_code}
                  </Link>
                  <span className="text-[15px] font-medium">{data.project.project_name}</span>
                  <StatusBadge status={data.project.status} label={data.project.status_label} />
                </div>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  {data.project.division_name} ({data.project.division_code}) · {data.project.category_label}
                  {data.project.contractor_name ? ` · ${data.project.contractor_name}` : ""}
                </p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Period <span className="num font-medium text-foreground">{formatDate(data.period.start)}</span>
                  {" to "}
                  <span className="num font-medium text-foreground">{formatDate(data.period.end)}</span>
                  {" · "}
                  {dates.length} reporting day{dates.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.04em] text-muted-foreground">Activities</div>
                  <div className="text-[21px] font-semibold num">{data.summary.activities}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.04em] text-muted-foreground">Measurable</div>
                  <div className="text-[21px] font-semibold num">{data.summary.measurable_activities}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.04em] text-muted-foreground">Indicative progress</div>
                  <div className="text-[21px] font-semibold num">
                    {data.summary.indicative_progress === null ? "—" : formatPercent(data.summary.indicative_progress)}
                  </div>
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="Weekly progress matrix" description={data.methodology} flush>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-border bg-[#f7f9fb] text-[11px] uppercase tracking-[0.03em] text-muted-foreground">
                    <th rowSpan={2} className="px-3 py-2 pl-4 text-left font-medium align-bottom">Activity</th>
                    <th rowSpan={2} className="px-3 py-2 text-left font-medium align-bottom">Unit</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium align-bottom">Total scope</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium align-bottom">Opening</th>
                    {dates.map((iso) => (
                      <th key={iso} className="px-2 py-2 text-right font-medium">
                        {formatDate(iso).slice(0, 6)}
                      </th>
                    ))}
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium align-bottom">Period total</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium align-bottom">Cumulative</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium align-bottom">Remaining</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium align-bottom">Completion</th>
                    <th rowSpan={2} className="px-3 py-2 pr-4 text-left font-medium align-bottom">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.length === 0 ? (
                    <tr>
                      <td colSpan={8 + dates.length}>
                        <EmptyState
                          title="No active activities for this project"
                          description="Add activities on the project page to generate a weekly matrix."
                        />
                      </td>
                    </tr>
                  ) : (
                    data.rows.map((row) => (
                      <tr key={row.activity_id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#fafbfc]">
                        <td className="px-3 py-2 pl-4">
                          <div className="font-medium">{row.activity_name}</div>
                          <div className="text-[11.5px] text-muted-foreground">
                            {row.activity_code}
                            {row.target_date ? ` · target ${formatDate(row.target_date).slice(0, 10)}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{row.unit_symbol}</td>
                        <td className="px-3 py-2 text-right num">{formatNumber(row.total_quantity)}</td>
                        <td className="px-3 py-2 text-right num text-muted-foreground">{formatNumber(row.opening_completed)}</td>
                        {dates.map((iso) => {
                          const value = row.daily[iso];
                          return (
                            <td key={iso} className={`px-2 py-2 text-right num ${value ? "font-medium" : "text-[#c3ccd4]"}`}>
                              {value ? formatNumber(value) : "·"}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right num font-medium">{formatNumber(row.period_total)}</td>
                        <td className="px-3 py-2 text-right num font-medium">{formatNumber(row.cumulative_completed)}</td>
                        <td className={`px-3 py-2 text-right num ${row.remaining_quantity < 0 ? "text-[#b42318]" : "text-muted-foreground"}`}>
                          {formatNumber(row.remaining_quantity)}
                        </td>
                        <td className="px-3 py-2 text-right num">
                          {row.completion_percent === null ? "—" : formatPercent(row.completion_percent)}
                          {row.over_completed ? <span className="ml-1 text-[#b42318]">▲</span> : null}
                        </td>
                        <td className="px-3 py-2 pr-4 text-muted-foreground">{row.remarks || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="border-t border-border px-4 py-2.5 text-[11.5px] text-muted-foreground">
              Opening = cumulative work completed before the period start. Period total = sum of daily
              entries in the period. Cumulative = opening + period total. Daily columns are never
              summed across different units of measurement at the report level.
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

export default function WeeklyReportsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-64 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      }
    >
      <WeeklyPageInner />
    </React.Suspense>
  );
}
