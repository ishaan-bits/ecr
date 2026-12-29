"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, FileSpreadsheet, RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DailyReportListItem, Option } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, Field, SelectControl, TextInput, SearchInput, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";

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
        title="Daily reports"
        subtitle="One report per project per reporting date, with activity-level quantity entries"
        actions={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
              <RefreshCw className={isFetching ? "animate-spin" : ""} />
              Refresh
            </Button>
            {can("dpr.create") && (
              <Button type="button" size="sm" onClick={() => router.push("/portal/reports/daily/entry")}>
                <ClipboardList className="size-4" />
                Record daily progress
              </Button>
            )}
            {can("excel_import.upload") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => router.push("/portal/reports/excel")}
              >
                <FileSpreadsheet className="size-4" />
                Upload Excel
              </Button>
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
        <Field label="From" htmlFor="dr-from" className="w-44">
          <TextInput
            id="dr-from"
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </Field>
        <Field label="To" htmlFor="dr-to" className="w-44">
          <TextInput
            id="dr-to"
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </Field>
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
            className="h-8 rounded-md px-2.5 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
          >
            Clear
          </button>
        ) : null}
        <span className="ml-auto text-[11.5px] text-muted-foreground">
          {isLoading
            ? "Loading…"
            : `${data?.count ?? rows.length} report${(data?.count ?? rows.length) === 1 ? "" : "s"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell className="border-0 rounded-none">
          <DataTable
            headers={["Reporting date", "Project", "Division", "Status", "Entries", "Submitted by", "Last updated"]}
            minWidth={940}
          >
            {isLoading ? (
              <LoadingRows columns={7} rows={8} />
            ) : isError ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    title="Could not load daily reports"
                    description={(error as Error)?.message}
                    action={
                      <Button type="button" onClick={() => void refetch()}>
                        Try again
                      </Button>
                    }
                  />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    title={hasFilters ? "No reports match these filters" : "No daily reports yet"}
                    description={
                      hasFilters
                        ? "Adjust or clear the filters to see more reports."
                        : "Open the entry sheet to record the first daily progress report."
                    }
                    action={can("dpr.create") &&
                      <Button type="button" onClick={() => router.push("/portal/reports/daily/entry")}>
                        Record daily progress
                      </Button>
                    }
                  />
                </td>
              </tr>
            ) : (
              rows.map((report) => {
                const detailHref = `/portal/reports/daily/entry?project=${report.project}&date=${report.reporting_date}`;
                return (
                  <tr
                    key={report.id}
                    onClick={() => router.push(detailHref)}
                    className="cursor-pointer border-b border-[#eef1f4] last:border-0 hover:bg-[#f8fafc]"
                  >
                    <TextCell className="num font-medium">
                      <Link
                        href={detailHref}
                        onClick={(event) => event.stopPropagation()}
                        className="text-foreground underline-offset-2 hover:text-primary hover:underline"
                      >
                        {formatDate(report.reporting_date)}
                      </Link>
                    </TextCell>
                    <td className="px-3 py-2.5">
                      <Link
                        href={`/portal/projects/${report.project}`}
                        onClick={(event) => event.stopPropagation()}
                        className="font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {report.project_name}
                      </Link>
                      <div className="max-w-64 truncate text-[12px] text-muted-foreground">
                        {report.project_code}
                      </div>
                    </td>
                    <TextCell className="text-muted-foreground">{report.division_code}</TextCell>
                    <TextCell>
                      <StatusBadge status={report.status} label={report.status_label} />
                    </TextCell>
                    <NumericCell>{report.entry_count}</NumericCell>
                    <TextCell className="text-muted-foreground">{report.submitted_by ?? "—"}</TextCell>
                    <TextCell className="num text-muted-foreground">{formatDateTime(report.updated_at)}</TextCell>
                  </tr>
                );
              })
            )}
          </DataTable>
        </TableShell>
      </Panel>
    </div>
  );
}
