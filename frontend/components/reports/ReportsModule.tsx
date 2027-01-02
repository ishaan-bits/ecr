"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, FileSpreadsheet, RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DailyReportListItem, Option } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import {
  EmptyState,
  Field,
  LoadingRows,
  SearchInput,
  SelectControl,
  TextInput,
  Toolbar,
} from "@/components/shared/Controls";
import { DataTable, NumericCell, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { WeeklyReport } from "@/components/reports/WeeklyReport";

type TabKey =
  | "all"
  | "drafts"
  | "pending"
  | "returned"
  | "verified"
  | "consolidated"
  | "weekly";

interface TabDef {
  key: TabKey;
  label: string;
}

/** Tabs available per role — sentence case, no pills. */
const TABS_BY_ROLE: Record<string, TabDef[]> = {
  cste: [
    { key: "verified", label: "Verified" },
    { key: "weekly", label: "Weekly" },
    { key: "consolidated", label: "Consolidated" },
  ],
  deputy_cste: [
    { key: "pending", label: "Pending review" },
    { key: "verified", label: "Verified" },
    { key: "returned", label: "Returned" },
    { key: "weekly", label: "Weekly" },
  ],
  sse: [
    { key: "all", label: "All my reports" },
    { key: "drafts", label: "Drafts" },
    { key: "pending", label: "Pending review" },
    { key: "returned", label: "Returned" },
    { key: "verified", label: "Verified" },
  ],
};

/** Shared links (?status=…) resolve to the matching tab. */
const STATUS_TO_TAB: Record<string, TabKey> = {
  draft: "drafts",
  submitted: "pending",
  returned: "returned",
  reviewed: "verified",
  approved: "verified",
  verified: "verified",
};

const HEADERS: Record<TabKey, { title: string; subtitle: string }> = {
  all: {
    title: "All my reports",
    subtitle: "Every daily report visible to you, across your assigned projects",
  },
  drafts: {
    title: "Drafts",
    subtitle: "Reports you have started but not yet submitted for review",
  },
  pending: {
    title: "Pending review",
    subtitle: "Submitted reports waiting for verification",
  },
  returned: {
    title: "Returned",
    subtitle: "Reports returned for correction — fix the entries and resubmit",
  },
  verified: {
    title: "Verified",
    subtitle: "Verified reports, included in headquarters monitoring",
  },
  consolidated: {
    title: "Consolidated verified reports",
    subtitle: "Consolidated verified reports across divisions",
  },
  weekly: {
    title: "Weekly reports",
    subtitle:
      "Consolidates daily entries for any period, with opening balance, daily columns, totals and completion",
  },
};

const EMPTY: Record<Exclude<TabKey, "weekly">, { title: string; description: string }> = {
  all: {
    title: "No daily reports yet",
    description: "Open the entry sheet to record the first daily progress report.",
  },
  drafts: {
    title: "No drafts",
    description: "Reports you save without submitting appear here.",
  },
  pending: {
    title: "Nothing pending review",
    description: "All submitted reports you can see have been verified.",
  },
  returned: {
    title: "Nothing to correct",
    description: "No reports have been returned for correction.",
  },
  verified: {
    title: "No verified reports yet",
    description: "Verified reports appear here once a reviewer verifies them.",
  },
  consolidated: {
    title: "No verified reports to consolidate",
    description: "Verified reports show up here for consolidation.",
  },
};

/**
 * Shared daily-report list module: role tabs + filters + table, used by
 * /portal/reports, /portal/reports/review and /portal/reports/daily.
 * Query params (tab, status, division, project, date_from, date_to, search)
 * are read from the URL so links stay shareable.
 */
export function ReportsModule({ initialTab }: { initialTab?: string }) {
  const { can, session } = useAuth();
  const filters = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const role = session?.role ?? "";
  const tabs = TABS_BY_ROLE[role] ?? TABS_BY_ROLE.sse;

  const urlTab = filters.get("tab");
  const statusParam = filters.get("status") ?? "";
  const candidate = urlTab ?? initialTab ?? STATUS_TO_TAB[statusParam] ?? tabs[0].key;
  const tab: TabKey = tabs.some((item) => item.key === candidate)
    ? (candidate as TabKey)
    : tabs[0].key;

  const [search, setSearch] = React.useState(filters.get("search") ?? "");
  const [division, setDivision] = React.useState(
    filters.get("division") ?? String(session?.workspace?.division_id ?? ""),
  );
  const [statusFilter, setStatusFilter] = React.useState(tab === "all" ? statusParam : "");
  const [dateFrom, setDateFrom] = React.useState(filters.get("date_from") ?? "");
  const [dateTo, setDateTo] = React.useState(filters.get("date_to") ?? "");
  const projectParam = filters.get("project") ?? "";

  const { data: options } = useOptions();
  const { data: divisionsData } = useDivisions();

  const divisionOptions: Option[] = React.useMemo(
    () =>
      (divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    [divisionsData],
  );

  const params = React.useMemo(() => {
    const base: Record<string, string | number | undefined> = {
      search: search || undefined,
      division: division || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      project: projectParam || undefined,
      limit: 200,
    };
    if (tab === "all") {
      base.status = statusFilter || undefined;
    } else if (tab === "drafts") {
      base.status = "draft";
      base.mine = 1;
    } else if (tab === "pending") {
      base.status = "submitted";
    } else if (tab === "returned") {
      base.status = "returned";
    } else if (tab === "verified" || tab === "consolidated") {
      base.status = "verified";
    }
    return base;
  }, [search, division, dateFrom, dateTo, projectParam, statusFilter, tab]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["daily-reports", params],
    queryFn: () =>
      api.get<{ count: number; results: DailyReportListItem[] }>("/reports/daily/", {
        query: params,
      }),
    enabled: tab !== "weekly",
  });

  const rows = data?.results ?? [];
  const hasFilters = Boolean(search || division || dateFrom || dateTo || statusFilter);

  function selectTab(next: TabKey) {
    const query = new URLSearchParams();
    query.set("tab", next);
    if (search) query.set("search", search);
    if (division) query.set("division", division);
    if (projectParam) query.set("project", projectParam);
    if (dateFrom) query.set("date_from", dateFrom);
    if (dateTo) query.set("date_to", dateTo);
    if (next === "all" && statusFilter) query.set("status", statusFilter);
    router.push(`${pathname}?${query.toString()}`);
  }

  // Keep the address bar in step with tab + filters so the current view can be
  // copied and shared. The incoming URL is left untouched on first render.
  const firstSync = React.useRef(true);
  const lastSynced = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (firstSync.current) {
      firstSync.current = false;
      return;
    }
    const query = new URLSearchParams(filters.toString());
    query.set("tab", tab);
    if (search) query.set("search", search);
    else query.delete("search");
    if (division) query.set("division", division);
    else query.delete("division");
    if (projectParam) query.set("project", projectParam);
    else query.delete("project");
    if (dateFrom) query.set("date_from", dateFrom);
    else query.delete("date_from");
    if (dateTo) query.set("date_to", dateTo);
    else query.delete("date_to");
    if (tab === "all" && statusFilter) query.set("status", statusFilter);
    else query.delete("status");
    const next = query.toString();
    if (next === filters.toString()) {
      lastSynced.current = null;
      return;
    }
    if (lastSynced.current === next) return;
    lastSynced.current = next;
    router.replace(`${pathname}?${next}`);
  }, [filters, pathname, router, tab, search, division, projectParam, dateFrom, dateTo, statusFilter]);

  const header = HEADERS[tab];
  const emptyCopy = tab === "weekly" ? EMPTY.all : EMPTY[tab as Exclude<TabKey, "weekly">];
  const filteredEmpty = tab === "all" && hasFilters;

  return (
    <div>
      <PageHeader
        title={header.title}
        subtitle={header.subtitle}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={tab === "weekly"}
            >
              <RefreshCw className={isFetching ? "animate-spin" : ""} />
              Refresh
            </Button>
            {can("dpr.create") && (
              <Button
                type="button"
                size="sm"
                onClick={() => router.push("/portal/reports/daily/entry")}
              >
                <ClipboardList className="size-4" />
                New DPR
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

      <div className="mb-5 border-b border-border">
        <nav aria-label="Report views" className="-mb-px flex flex-wrap items-center gap-1">
          {tabs.map((item) => {
            const active = item.key === tab;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => selectTab(item.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "border-b-2 px-3 py-2 text-[13.5px] transition-colors duration-150",
                  active
                    ? "border-[#245f93] font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {tab === "weekly" ? (
        <WeeklyReport hideHeader />
      ) : (
        <>
          <Toolbar>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search project code or name…"
              className="w-64"
            />
            <SelectControl
              value={division}
              onChange={setDivision}
              options={divisionOptions}
              placeholder="All divisions"
              className="w-44"
              aria-label="Filter by division"
            />
            {tab === "all" ? (
              <SelectControl
                value={statusFilter}
                onChange={setStatusFilter}
                options={options?.report_statuses ?? []}
                placeholder="All statuses"
                className="w-40"
                aria-label="Filter by status"
              />
            ) : null}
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
                  setStatusFilter("");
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
                        title={filteredEmpty ? "No reports match these filters" : emptyCopy.title}
                        description={
                          filteredEmpty
                            ? "Adjust or clear the filters to see more reports."
                            : emptyCopy.description
                        }
                        action={
                          can("dpr.create") && (
                            <Button
                              type="button"
                              onClick={() => router.push("/portal/reports/daily/entry")}
                            >
                              New DPR
                            </Button>
                          )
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
                        <TextCell className="num text-muted-foreground">
                          {formatDateTime(report.updated_at)}
                        </TextCell>
                      </tr>
                    );
                  })
                )}
              </DataTable>
            </TableShell>
          </Panel>
        </>
      )}
    </div>
  );
}
