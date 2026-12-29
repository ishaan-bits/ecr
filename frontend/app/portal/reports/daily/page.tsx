"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, FileSpreadsheet } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DailyReportListItem, Option } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, SearchInput, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";

export default function DailyReportsPage() {
  return <React.Suspense><ReportList /></React.Suspense>;
}

function ReportList() {
  const { can, session } = useAuth();
  const filters = useSearchParams();
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [division, setDivision] = React.useState(filters.get("division") ?? String(session?.workspace?.division_id ?? ""));
  const [status, setStatus] = React.useState(filters.get("status") ?? "");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");

  const { data: options } = useOptions();
  const { data: divisionsData } = useDivisions();

  const divisionOptions: Option[] = React.useMemo(
    () =>
      (divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    [divisionsData],
  );

  const params = React.useMemo(
    () => ({
      search: search || undefined,
      division: division || undefined,
      status: status || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      limit: 200,
    }),
    [search, division, status, dateFrom, dateTo],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["daily-reports", params],
    queryFn: () => api.get<{ count: number; results: DailyReportListItem[] }>("/reports/daily/", { query: params }),
  });

  const rows = data?.results ?? [];
  const hasFilters = Boolean(search || division || status || dateFrom || dateTo);

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Daily Progress Reports" }]} />
        }
        title="Daily Progress Reports"
        subtitle="One report per project per reporting date, with activity-level quantity entries"
        actions={
          <>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
            >
              Refresh
            </button>
            {can("dpr.create") && <button
              type="button"
              onClick={() => router.push("/portal/reports/daily/entry")}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90"
            >
              <ClipboardList className="size-4" />
              Record Daily Progress
            </button>}
            {can("excel_import.upload") && (
              <button
                type="button"
                onClick={() => router.push("/portal/reports/excel")}
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
              >
                <FileSpreadsheet className="size-4" />
                Upload Excel
              </button>
            )}
          </>
        }
      />

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search project code or name…" className="w-64" />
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
          options={options?.report_statuses ?? []}
          placeholder="All statuses"
          className="w-40"
          aria-label="Filter by status"
        />
        <label className="mb-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
          From
          <input
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
            className="h-8 rounded-[3px] border border-input bg-white px-2 text-[12.5px] focus:border-primary focus:outline-none"
            aria-label="From date"
          />
        </label>
        <label className="mb-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
          To
          <input
            type="date"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
            className="h-8 rounded-[3px] border border-input bg-white px-2 text-[12.5px] focus:border-primary focus:outline-none"
            aria-label="To date"
          />
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDivision("");
              setStatus("");
              setDateFrom("");
              setDateTo("");
            }}
            className="mb-0.5 h-8 rounded-[3px] px-2.5 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
          >
            Clear
          </button>
        ) : null}
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading
            ? "Loading…"
            : `${data?.count ?? rows.length} report${(data?.count ?? rows.length) === 1 ? "" : "s"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell>
          <DataTable
            headers={["Reporting date", "Project", "Division", "Status", "Entries", "Submitted by", "Last updated", ""]}
            minWidth={980}
          >
            {isLoading ? (
              <LoadingRows columns={8} rows={8} />
            ) : isError ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    title="Could not load daily reports"
                    description={(error as Error)?.message}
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
                <td colSpan={8}>
                  <EmptyState
                    title={hasFilters ? "No reports match these filters" : "No daily reports yet"}
                    description={
                      hasFilters
                        ? "Adjust or clear the filters to see more reports."
                        : "Open the entry sheet to record the first daily progress report."
                    }
                    action={can("dpr.create") &&
                      <button
                        type="button"
                        onClick={() => router.push("/portal/reports/daily/entry")}
                        className="h-8 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
                      >
                        Record Daily Progress
                      </button>
                    }
                  />
                </td>
              </tr>
            ) : (
              rows.map((report) => (
                <tr key={report.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <TextCell className="num">{formatDate(report.reporting_date)}</TextCell>
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/portal/projects/${report.project}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {report.project_code}
                    </Link>
                    <div className="max-w-64 truncate text-[12px] text-muted-foreground">
                      {report.project_name}
                    </div>
                  </td>
                  <TextCell className="text-muted-foreground">{report.division_code}</TextCell>
                  <TextCell>
                    <StatusBadge status={report.status} label={report.status_label} />
                  </TextCell>
                  <NumericCell>{report.entry_count}</NumericCell>
                  <TextCell className="text-muted-foreground">{report.submitted_by ?? "—"}</TextCell>
                  <TextCell className="num text-muted-foreground">{formatDateTime(report.updated_at)}</TextCell>
                  <td className="px-3 py-2.5 pr-4 text-right">
                    <Link
                      href={`/portal/reports/daily/entry?project=${report.project}&date=${report.reporting_date}`}
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                    >
                      Open <ArrowRight className="size-3.5" />
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </Panel>
    </div>
  );
}
