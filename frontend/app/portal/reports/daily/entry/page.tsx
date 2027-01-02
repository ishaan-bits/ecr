"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileSpreadsheet, Save } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { DailyReportPayload, DailyReportRow, Option, Project } from "@/lib/api/types";
import { useDivisions } from "@/lib/hooks";
import { formatDate, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Field, SelectControl, TextInput, EmptyState } from "@/components/shared/Controls";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface EditableRow {
  activity_id: number;
  activity_code: string;
  activity_name: string;
  unit_symbol: string;
  total_quantity: number;
  opening_completed: number;
  previously_completed: number;
  pending_quantity: number;
  target_date: string | null;
  quantity: string;
  manpower: string;
  remarks: string;
}

/** prepare payload rows carry the verified baseline plus submitted-but-unverified quantity. */
type PreparedRow = DailyReportRow & { pending_quantity?: number };
type PreparedPayload = Omit<DailyReportPayload, "rows"> & { rows: PreparedRow[] };

interface OverCompletionItem {
  activity_id: number;
  activity_code: string;
  planned: number;
  cumulative: number;
  excess: number;
  unit: string;
}

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function payloadToRows(payload: PreparedPayload): EditableRow[] {
  return payload.rows.map((row) => ({
    activity_id: row.activity_id,
    activity_code: row.activity_code,
    activity_name: row.activity_name,
    unit_symbol: row.unit_symbol,
    total_quantity: row.total_quantity,
    opening_completed: row.opening_completed,
    previously_completed: row.previously_completed,
    pending_quantity: row.pending_quantity ?? 0,
    target_date: row.target_date,
    quantity: row.entered_quantity === null || row.entered_quantity === undefined ? "" : String(row.entered_quantity),
    manpower: row.manpower === null || row.manpower === undefined ? "" : String(row.manpower),
    remarks: row.entry_remarks ?? "",
  }));
}

function buildEntries(rows: EditableRow[]) {
  return rows
    .filter((row) => row.quantity.trim() !== "" || row.manpower.trim() !== "" || row.remarks.trim() !== "")
    .map((row) => ({
      activity_id: row.activity_id,
      quantity_completed: row.quantity.trim() === "" ? null : row.quantity.trim(),
      manpower: row.manpower.trim() === "" ? null : Number(row.manpower),
      remarks: row.remarks,
    }));
}

function rowMath(row: EditableRow) {
  const entered = row.quantity.trim() === "" ? 0 : Number(row.quantity) || 0;
  const cumulative = row.previously_completed + entered;
  const remaining = row.total_quantity - cumulative;
  const percent =
    row.total_quantity > 0 ? Math.min(100, (cumulative / row.total_quantity) * 100) : null;
  return { entered, cumulative, remaining, percent };
}

/* -------------------------------------------------------------------------- */
/* Project + date picker (no project selected)                                */
/* -------------------------------------------------------------------------- */

function EntryPicker() {
  const router = useRouter();
  const { session } = useAuth();
  const { data: divisionsData } = useDivisions();
  const [project, setProject] = React.useState("");
  const [division, setDivision] = React.useState(String(session?.workspace?.division_id ?? ""));
  const [date, setDate] = React.useState(todayIso());

  const { data: projects } = useQuery({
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

  return (
    <Panel title="Record daily progress" description="Choose a project and reporting date to open the entry sheet">
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <Field label="Division" htmlFor="pick-division">
          <SelectControl
            id="pick-division"
            value={division}
            onChange={(value) => {
              setDivision(value);
              setProject("");
            }}
            options={divisionOptions}
            placeholder="All divisions"
          />
        </Field>
        <Field label="Reporting date" htmlFor="pick-date">
          <TextInput id="pick-date" type="date" value={date} max={todayIso()} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <Field label="Project" htmlFor="pick-project" className="sm:col-span-2">
          <SelectControl
            id="pick-project"
            value={project}
            onChange={setProject}
            options={projectOptions}
            placeholder={projectOptions.length ? "Select a project…" : "Loading projects…"}
          />
        </Field>
      </div>
      <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
        <Button
          type="button"
          disabled={!project}
          onClick={() => router.push(`/portal/reports/daily/entry?project=${project}&date=${date}`)}
        >
          Open entry sheet
        </Button>
        <Link
          href="/portal/reports/daily"
          className="text-[12.5px] font-medium text-primary hover:underline"
        >
          View existing reports
        </Link>
      </div>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* Entry sheet                                                                 */
/* -------------------------------------------------------------------------- */

function EntrySheet({ projectId, date }: { projectId: string; date: string }) {
  const { session, can } = useAuth();
  const [remark, setRemark] = React.useState("");
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["daily-entry", projectId, date],
    queryFn: () =>
      api.get<PreparedPayload>("/reports/daily/prepare/", { query: { project: projectId, date } }),
  });

  const [rows, setRows] = React.useState<EditableRow[]>([]);
  const [header, setHeader] = React.useState({
    railway_site_supervisor: "",
    agency_site_supervisor: "",
    general_remarks: "",
    constraints: "",
  });
  const [reportId, setReportId] = React.useState<number | null>(null);
  const [reportStatus, setReportStatus] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [overCompletion, setOverCompletion] = React.useState<OverCompletionItem[] | null>(null);
  const [pendingAction, setPendingAction] = React.useState<"save" | "submit">("save");

  React.useEffect(() => {
    if (!data) return;
    setRows(payloadToRows(data));
    setReportId(data.report?.id ?? null);
    setReportStatus(data.report?.status ?? null);
    setHeader({
      railway_site_supervisor: data.report?.railway_site_supervisor ?? data.project?.railway_site_supervisor ?? "",
      agency_site_supervisor: data.report?.agency_site_supervisor ?? data.project?.agency_site_supervisor ?? "",
      general_remarks: data.report?.general_remarks ?? "",
      constraints: data.report?.constraints ?? "",
    });
    setDirty(false);
    setFormError(null);
  }, [data]);

  const own = data?.report?.submitted_by === session?.user?.username;
  const editable = !data?.report ? can("dpr.create") : own && can("dpr.edit_own_draft") && (reportStatus === "draft" || reportStatus === "returned");
  const canReturn = !own && can("dpr.return") && (reportStatus === "submitted" || reportStatus === "reviewed");

  const updateRow = (activityId: number, patch: Partial<EditableRow>) => {
    setRows((current) =>
      current.map((row) => (row.activity_id === activityId ? { ...row, ...patch } : row)),
    );
    setDirty(true);
    setNotice(null);
  };

  const totals = React.useMemo(() => {
    let enteredCount = 0;
    let progressCount = 0;
    let manpower = 0;
    let overCount = 0;
    for (const row of rows) {
      const math = rowMath(row);
      if (row.quantity.trim() !== "") enteredCount += 1;
      if (math.entered > 0) progressCount += 1;
      manpower += row.manpower.trim() === "" ? 0 : Number(row.manpower) || 0;
      if (math.remaining < 0) overCount += 1;
    }
    return { enteredCount, progressCount, manpower, overCount, total: rows.length };
  }, [rows]);

  /* Warn before navigating away with unsaved, editable changes. */
  React.useEffect(() => {
    if (!dirty || !editable) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [dirty, editable]);

  const focusQty = (index: number) => {
    const input = document.querySelector<HTMLInputElement>(`[data-qty-row="${index}"]`);
    if (input && !input.disabled) {
      input.focus();
      input.select();
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (options: { allowOver: boolean; nextStatus?: "draft" | "submit" }) => {
      const body = {
        project: Number(projectId),
        reporting_date: date,
        entries: buildEntries(rows),
        status: "draft",
        railway_site_supervisor: header.railway_site_supervisor,
        agency_site_supervisor: header.agency_site_supervisor,
        general_remarks: header.general_remarks,
        constraints: header.constraints,
        allow_over_completion: options.allowOver,
      };
      const saved = reportId
        ? await api.patch<DailyReportPayload>(`/reports/daily/${reportId}/`, {
            entries: body.entries,
            reporting_date: date,
            railway_site_supervisor: body.railway_site_supervisor,
            agency_site_supervisor: body.agency_site_supervisor,
            general_remarks: body.general_remarks,
            constraints: body.constraints,
            allow_over_completion: options.allowOver,
          })
        : await api.post<DailyReportPayload>("/reports/daily/", body);

      const savedId = saved.report?.id ?? null;
      setReportId(savedId);
      if (options.nextStatus === "submit" && savedId) {
        return await api.post<DailyReportPayload>(`/reports/daily/${savedId}/submit/`);
      }
      return saved;
    },
    onSuccess: (payload) => {
      setOverCompletion(null);
      setFormError(null);
      setDirty(false);
      setReportId(payload.report?.id ?? null);
      setReportStatus(payload.report?.status ?? null);
      setRows(payloadToRows(payload));
      setNotice(
        payload.report?.status === "submitted"
          ? "Daily progress report submitted for review."
          : "Draft saved.",
      );
      void queryClient.invalidateQueries();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const over = err.fields?.over_completion;
        if (Array.isArray(over) && over.length > 0) {
          setOverCompletion(over as OverCompletionItem[]);
          return;
        }
        setFormError(err.detail);
      } else {
        setFormError("Could not save the report.");
      }
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (target: "review" | "return") =>
      api.post<DailyReportPayload>(
        `/reports/daily/${reportId}/${target}/`,
        target === "return" ? { remark } : undefined,
      ),
    onSuccess: (payload) => {
      setReportStatus(payload.report?.status ?? null);
      setRows(payloadToRows(payload));
      setFormError(null);
      setNotice(
        payload.report?.status === "reviewed"
          ? "Verified — this report is now included in headquarters monitoring."
          : "Report returned for correction.",
      );
      void queryClient.invalidateQueries();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.detail : "Transition failed."),
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
        <div className="h-72 animate-pulse rounded bg-[#eef1f4]" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Panel>
        <EmptyState
          title="Could not open the entry sheet"
          description={(error as Error)?.message}
          action={
            <Button type="button" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      </Panel>
    );
  }

  const projectInfo = data.project ?? {
    id: Number(projectId),
    project_code: data.report?.project_code ?? "",
    project_name: data.report?.project_name ?? "",
    division_name: data.report?.division_name ?? "",
    division_code: data.report?.division_code ?? "",
  };

  const busy = saveMutation.isPending || transitionMutation.isPending;

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/portal/projects/${projectInfo.id}`} className="text-[15px] font-semibold text-primary hover:underline">
                {projectInfo.project_code}
              </Link>
              <span className="text-[15px] font-medium">{projectInfo.project_name}</span>
              {reportStatus ? (
                <StatusBadge status={reportStatus} />
              ) : (
                <StatusBadge status="draft" label="New report" />
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {projectInfo.division_code ? `${projectInfo.division_name} (${projectInfo.division_code}) · ` : ""}
              Reporting date <span className="num font-medium text-foreground">{formatDate(data.report?.reporting_date ?? data.reporting_date ?? date)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/portal/reports/daily"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <ArrowLeft className="size-3.5" /> All reports
            </Link>
          </div>
        </div>

        {canReturn && (
          <div className="mt-3 flex gap-2">
            <TextInput
              aria-label="Reviewer remark"
              placeholder="Reason for correction"
              value={remark}
              maxLength={400}
              onChange={(e) => setRemark(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy || !remark.trim()}
              onClick={() => transitionMutation.mutate("return")}
            >
              Return for correction
            </Button>
          </div>
        )}
        {data.report?.reviewer_remark ? (
          <p className="mt-3 rounded-md border border-[#f0e0b8] bg-[#fff7e6] px-3 py-2 text-[12.5px] text-[#996515]">
            Reviewer remark: {data.report.reviewer_remark}
          </p>
        ) : null}
        {canReturn ? (
          <p className="mt-3 rounded-md border border-[#cfdff0] bg-[#eff6fc] px-3 py-2 text-[12.5px] text-[#245f93]">
            Reviewer view — this report is awaiting verification. Check the entries, then verify it
            or return it for correction.
          </p>
        ) : !editable && reportStatus ? (
          <p className="mt-3 rounded-md border border-[#cfdff0] bg-[#eff6fc] px-3 py-2 text-[12.5px] text-[#245f93]">
            This report is <span className="font-medium">{reportStatus}</span> and read-only.
            {reportStatus === "submitted"
              ? " A reviewer can verify it or return it for correction."
              : ""}
          </p>
        ) : null}

        {notice ? (
          <p
            role="status"
            className="mt-3 rounded-md border border-[#c9e7d5] bg-[#edf8f1] px-3 py-2 text-[12.5px] text-[#18794e]"
          >
            {notice}
          </p>
        ) : null}
        {formError ? (
          <p
            role="alert"
            className="mt-3 rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3 py-2 text-[12.5px] text-[#b42318]"
          >
            {formError}
          </p>
        ) : null}

        <div className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Railway site supervisor" htmlFor="sup-rly">
            <TextInput
              id="sup-rly"
              value={header.railway_site_supervisor}
              disabled={!editable || busy}
              onChange={(event) => {
                setHeader((h) => ({ ...h, railway_site_supervisor: event.target.value }));
                setDirty(true);
              }}
            />
          </Field>
          <Field label="Agency site supervisor" htmlFor="sup-agency">
            <TextInput
              id="sup-agency"
              value={header.agency_site_supervisor}
              disabled={!editable || busy}
              onChange={(event) => {
                setHeader((h) => ({ ...h, agency_site_supervisor: event.target.value }));
                setDirty(true);
              }}
            />
          </Field>
          <Field label="General remarks" htmlFor="gen-remarks">
            <TextInput
              id="gen-remarks"
              value={header.general_remarks}
              disabled={!editable || busy}
              onChange={(event) => {
                setHeader((h) => ({ ...h, general_remarks: event.target.value }));
                setDirty(true);
              }}
            />
          </Field>
          <Field label="Constraints / issues" htmlFor="constraints">
            <TextInput
              id="constraints"
              value={header.constraints}
              disabled={!editable || busy}
              onChange={(event) => {
                setHeader((h) => ({ ...h, constraints: event.target.value }));
                setDirty(true);
              }}
            />
          </Field>
        </div>
      </Panel>

      {/* Quiet live summary — one line of figures instead of cards */}
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
        <span>
          Updated <span className="font-medium num text-foreground">{totals.enteredCount}</span> of{" "}
          <span className="num">{totals.total}</span>
        </span>
        <span aria-hidden>·</span>
        <span>
          <span className="font-medium num text-foreground">{totals.progressCount}</span> with progress
        </span>
        <span aria-hidden>·</span>
        <span className={totals.overCount > 0 ? "font-medium text-[#b42318]" : ""}>
          <span className="num">{totals.overCount}</span> issues
        </span>
        <span aria-hidden>·</span>
        <span>
          <span className="font-medium num text-foreground">{formatNumber(totals.manpower)}</span>{" "}
          manpower total
        </span>
        <span aria-hidden>·</span>
        <span>
          {dirty ? (
            <span className="font-medium text-[#996515]">Unsaved changes</span>
          ) : reportId ? (
            <>Report saved</>
          ) : (
            <>Not saved yet</>
          )}
        </span>
      </div>

      {/* Spreadsheet-style entry grid */}
      <Panel
        title="Activity entry sheet"
        description="Enter today's completed quantity, manpower and remarks. Cumulative, remaining and completion update live."
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1280px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-border bg-[#f8fafc] text-[12.5px] font-semibold text-[#495869]">
                <th className="sticky left-0 z-10 w-10 bg-[#f8fafc] px-2 py-2.5 text-center">
                  Sl.
                </th>
                <th className="sticky left-10 z-10 bg-[#f8fafc] px-3 py-2.5 pl-4 text-left">
                  Work activity
                </th>
                <th className="px-3 py-2.5 text-left">Unit</th>
                <th className="px-3 py-2.5 text-right">Total scope</th>
                <th className="px-3 py-2.5 text-right">Previous</th>
                <th className="px-3 py-2.5 text-right">Pending</th>
                <th className="px-3 py-2.5 text-right">Today</th>
                <th className="px-3 py-2.5 text-right">Manpower</th>
                <th className="px-3 py-2.5 text-right">Cumulative</th>
                <th className="px-3 py-2.5 text-right">Balance</th>
                <th className="px-3 py-2.5 text-right">Completion</th>
                <th className="px-3 py-2.5 pr-4 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={12}>
                    <EmptyState
                      title="No active activities for this project"
                      description="Add measurable activities on the project page before recording progress."
                      action={
                        <Link
                          href={`/portal/projects/${projectId}`}
                          className={buttonVariants({ variant: "default", size: "sm" })}
                        >
                          Open project
                        </Link>
                      }
                    />
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const math = rowMath(row);
                  return (
                    <tr
                      key={row.activity_id}
                      className="group border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                    >
                      <td className="sticky left-0 z-10 w-10 border-r border-border bg-card px-2 py-2 text-center align-top text-[12.5px] num text-muted-foreground group-hover:bg-[#f8fafc]">
                        {index + 1}
                      </td>
                      <td className="sticky left-10 z-10 border-r border-border bg-card px-3 py-2 pl-4 align-top group-hover:bg-[#f8fafc]">
                        <div className="font-medium text-foreground">{row.activity_name}</div>
                        <div className="num text-[11.5px] text-muted-foreground">
                          {row.activity_code}
                          {row.target_date ? ` · target ${formatDate(row.target_date)}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top text-muted-foreground">{row.unit_symbol}</td>
                      <td className="px-3 py-2 text-right align-top num">{formatNumber(row.total_quantity)}</td>
                      <td className="px-3 py-2 text-right align-top num text-muted-foreground">
                        {formatNumber(row.previously_completed)}
                      </td>
                      <td className="px-3 py-2 text-right align-top text-[12.5px] num">
                        {row.pending_quantity > 0 ? (
                          <span className="text-[#A66B12]" title="Submitted, awaiting verification">
                            {formatNumber(row.pending_quantity)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          inputMode="decimal"
                          aria-label={`Quantity entered for ${row.activity_name}`}
                          data-qty-row={index}
                          value={row.quantity}
                          disabled={!editable || busy}
                          onChange={(event) => updateRow(row.activity_id, { quantity: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              focusQty(index + 1);
                            } else if (event.key === "ArrowUp") {
                              event.preventDefault();
                              focusQty(index - 1);
                            } else if (event.key === "ArrowDown") {
                              event.preventDefault();
                              focusQty(index + 1);
                            }
                          }}
                          onPaste={(event) => {
                            if (!editable || busy) return;
                            const raw = event.clipboardData.getData("text/plain");
                            const lines = raw.split(/\r?\n/);
                            while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
                            let values: string[];
                            if (lines.length > 1) {
                              values = lines;
                            } else if (raw.includes("\t")) {
                              values = (lines[0] ?? "").split("\t");
                            } else {
                              values = [];
                            }
                            const hasNewline = /[\r\n]/.test(raw);
                            // A single plain value pastes normally into the focused cell.
                            if (values.length <= 1 && !hasNewline) return;
                            if (values.length === 0) return;
                            event.preventDefault();
                            values.forEach((value, offset) => {
                              const target = rows[index + offset];
                              if (!target) return;
                              const trimmed = value.trim();
                              if (trimmed === "" || Number.isNaN(Number(trimmed))) return;
                              updateRow(target.activity_id, { quantity: trimmed });
                            });
                          }}
                          className="h-8 w-24 rounded-md border border-border-strong bg-[#f4f8fc] px-2 text-right text-[13px] num text-foreground transition-colors duration-150 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-[#f4f6f8] disabled:text-muted-foreground"
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          inputMode="numeric"
                          aria-label={`Manpower for ${row.activity_name}`}
                          value={row.manpower}
                          disabled={!editable || busy}
                          onChange={(event) => updateRow(row.activity_id, { manpower: event.target.value })}
                          className="h-8 w-16 rounded-md border border-border-strong bg-[#f4f8fc] px-2 text-right text-[13px] num text-foreground transition-colors duration-150 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-[#f4f6f8] disabled:text-muted-foreground"
                        />
                      </td>
                      <td className="px-3 py-2 text-right align-top num font-medium">{formatNumber(math.cumulative)}</td>
                      <td className={`px-3 py-2 text-right align-top num ${math.remaining < 0 ? "text-[#b42318]" : "text-muted-foreground"}`}>
                        {formatNumber(math.remaining)}
                      </td>
                      <td className="px-3 py-2 text-right align-top">
                        <span
                          className={`text-[13px] num font-medium ${
                            math.percent !== null && math.percent >= 100 ? "text-[#16805B]" : "text-foreground"
                          }`}
                        >
                          {math.percent === null ? "—" : `${math.percent.toFixed(0)}%`}
                        </span>
                      </td>
                      <td className="px-3 py-2 pr-4 align-top">
                        <input
                          type="text"
                          aria-label={`Remarks for ${row.activity_name}`}
                          value={row.remarks}
                          disabled={!editable || busy}
                          maxLength={500}
                          placeholder="—"
                          onChange={(event) => updateRow(row.activity_id, { remarks: event.target.value })}
                          className="h-8 w-full min-w-36 rounded-md border border-border-strong bg-[#f4f8fc] px-2 text-[13px] text-foreground transition-colors duration-150 placeholder:text-[#8a97a4] focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-[#f4f6f8] disabled:text-muted-foreground"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[12.5px]">
          <span className="text-muted-foreground">
            Blank rows are ignored. Quantities are never summed across different units of measurement.
          </span>
        </div>
      </Panel>

      {/* Sticky action bar */}
      <div className="sticky bottom-4 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-[0_1px_3px_rgba(23,33,43,0.08)]">
        <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-muted-foreground">
          {reportStatus ? (
            <StatusBadge status={reportStatus} />
          ) : (
            <StatusBadge status="draft" label="New report" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/portal/reports/daily"
            className={buttonVariants({ variant: "ghost" })}
          >
            Cancel
          </Link>
          {editable ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setFormError(null);
                  setPendingAction("save");
                  saveMutation.mutate({ allowOver: false });
                }}
              >
                <Save className="size-4" /> Save draft
              </Button>
              {can("dpr.submit") ? (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Submit this report to your Deputy CSTE for review?",
                      )
                    ) {
                      return;
                    }
                    setFormError(null);
                    setPendingAction("submit");
                    saveMutation.mutate({ allowOver: false, nextStatus: "submit" });
                  }}
                >
                  <CheckCircle2 className="size-4" /> Save and submit
                </Button>
              ) : null}
            </>
          ) : null}
          {reportStatus === "submitted" && !own && can("dpr.verify") ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() => transitionMutation.mutate("review")}
            >
              Verify report
            </Button>
          ) : null}
        </div>
      </div>

      {/* Over-completion confirmation */}
      <Dialog open={overCompletion !== null} onOpenChange={(open) => !open && setOverCompletion(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-[#996515]" />
              Confirm over-completion
            </DialogTitle>
            <DialogDescription>
              Reported quantity exceeds the planned scope for one or more activities. Review the
              figures, then confirm to save anyway (this is allowed and recorded).
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 overflow-y-auto rounded-[3px] border border-border">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-border bg-[#f8fafc] text-[12px] font-semibold text-[#495869]">
                  <th className="px-3 py-2 text-left">Activity</th>
                  <th className="px-3 py-2 text-right">Planned</th>
                  <th className="px-3 py-2 text-right">Reported</th>
                  <th className="px-3 py-2 text-right">Excess</th>
                </tr>
              </thead>
              <tbody>
                {(overCompletion ?? []).map((item) => (
                  <tr key={item.activity_id} className="border-b border-[#eef1f4] last:border-0">
                    <td className="px-3 py-1.5">{item.activity_code}</td>
                    <td className="px-3 py-1.5 text-right num">
                      {formatNumber(item.planned)} {item.unit}
                    </td>
                    <td className="px-3 py-1.5 text-right num">
                      {formatNumber(item.cumulative)} {item.unit}
                    </td>
                    <td className="px-3 py-1.5 text-right num text-[#b42318]">
                      +{formatNumber(item.excess)} {item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOverCompletion(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() =>
                saveMutation.mutate({
                  allowOver: true,
                  nextStatus: pendingAction === "submit" ? "submit" : undefined,
                })
              }
            >
              {saveMutation.isPending ? "Saving…" : "Confirm and save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EntryPageInner() {
  const searchParams = useSearchParams();
  const { session, can } = useAuth();
  const project = searchParams.get("project") ?? String(session?.workspace?.project_id ?? "");
  const date = searchParams.get("date") || todayIso();

  return (
    <div>
      <PageHeader
        title="Daily progress report"
        subtitle={
          project
            ? "Spreadsheet-style entry with live cumulative, balance and completion calculations"
            : "Choose a project and reporting date to open the entry sheet"
        }
        actions={
          can("excel_import.upload") ? (
            <Link
              href="/portal/reports/excel"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <FileSpreadsheet className="size-3.5" /> Upload Excel
            </Link>
          ) : null
        }
      />
      {project ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 whitespace-nowrap text-[13px]">
              <label htmlFor="sheet-date" className="font-medium text-[#495869]">
                Reporting date
              </label>
              <TextInput
                type="date"
                className="max-w-44"
                value={date}
                id="sheet-date"
                max={todayIso()}
                onChange={(e) => {
                  if (e.target.value)
                    window.location.assign(
                      `/portal/reports/daily/entry?project=${encodeURIComponent(project)}&date=${e.target.value}`,
                    );
                }}
              />
            </div>
          </div>
          <EntrySheet key={`${project}-${date}`} projectId={project} date={date} />
        </>
      ) : (
        <EntryPicker />
      )}
    </div>
  );
}

export default function DailyEntryPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-64 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      }
    >
      <EntryPageInner />
    </React.Suspense>
  );
}
