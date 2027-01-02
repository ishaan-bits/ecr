"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Info,
  Upload,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type {
  ExcelConfirmResult,
  ExcelCorrections,
  ExcelPreview,
  ExcelReadonlyResult,
  ExcelRow,
  Project,
} from "@/lib/api/types";
import type { Option } from "@/lib/api/types";
import { formatDate, formatDateShort, formatDateTime } from "@/lib/format";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, Field, LoadingRows, SelectControl } from "@/components/shared/Controls";
import { DataTable, TableShell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

type Props = { batchId: number; onExit: () => void };

const SEVERITY_META = {
  error: { icon: XCircle, className: "text-critical", label: "Blocking" },
  warning: { icon: AlertTriangle, className: "text-warning", label: "Warning" },
  info: { icon: Info, className: "text-muted-foreground", label: "Note" },
} as const;

const DUPLICATE_LABELS: Record<string, string> = {
  serial_conflict: "Same serial with a different activity",
  quantity_conflict: "Quantities conflict with another row",
  exact: "Exact repeat of an earlier row",
  repeated_serial: "Serial number already used",
  similar: "Similar description",
  incomplete: "Row is incomplete",
};

/** Editable cell input: pale blue surface, strong border, accent focus ring. */
const cellInputClass =
  "h-7 rounded-md border border-border-strong bg-[#f4f8fc] px-1.5 text-right text-[12px] num " +
  "focus:border-[#245f93] focus:outline-none focus:ring-2 focus:ring-[#245f93]/25 " +
  "disabled:bg-white disabled:text-muted-foreground";

/* -------------------------------------------------------------------------- */
/* Step indicator                                                             */
/* -------------------------------------------------------------------------- */

const WIZARD_STEPS = [
  { n: 1, label: "Upload" },
  { n: 2, label: "Review" },
  { n: 3, label: "Submit" },
] as const;

/** Compact "1 Upload · 2 Review · 3 Submit" progress line. */
export function StepIndicator({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol
      aria-label="Import progress"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]"
    >
      {WIZARD_STEPS.map((step, index) => {
        const state = step.n < current ? "done" : step.n === current ? "active" : "upcoming";
        return (
          <li key={step.n} className="flex items-center gap-2">
            {index > 0 ? <span aria-hidden className="h-px w-6 bg-border-strong" /> : null}
            <span
              className={cn(
                "inline-flex items-center gap-1",
                state === "active" ? "font-semibold text-[#245f93]" : "text-muted-foreground",
              )}
            >
              {state === "done" ? (
                <Check className="size-3 text-success" aria-hidden />
              ) : (
                <span className="num">{step.n}</span>
              )}
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function ReviewStep({ batchId, onExit }: Props) {
  const queryClient = useQueryClient();
  const [pending, setPending] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [initOpening, setInitOpening] = React.useState(false);
  const [result, setResult] = React.useState<ExcelConfirmResult | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [highlightRow, setHighlightRow] = React.useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["excel-batch", batchId],
    queryFn: () => api.get<ExcelPreview | ExcelReadonlyResult>(`/reports/excel/${batchId}/`),
    retry: (failureCount, err) =>
      !(err instanceof ApiError && err.status === 404) && failureCount < 1,
  });

  const readonly = data && "readonly" in data ? data : null;
  const preview = data && !("readonly" in data) ? data : null;
  const editable = preview?.batch.status === "awaiting_review";

  async function patch(corrections: ExcelCorrections): Promise<void> {
    setPending(true);
    setActionError(null);
    try {
      const next = await api.patch<ExcelPreview>(`/reports/excel/${batchId}/`, corrections);
      queryClient.setQueryData(["excel-batch", batchId], next);
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.detail : "Could not save the change.");
    } finally {
      setPending(false);
    }
  }

  async function confirmImport(submit: boolean) {
    setConfirming(true);
    setActionError(null);
    try {
      const outcome = await api.post<ExcelConfirmResult>(`/reports/excel/${batchId}/confirm/`, {
        submit,
        initialize_opening: initOpening,
      });
      setResult(outcome);
      setNotice(
        submit
          ? "Submitted for review — your Deputy CSTE will verify these reports."
          : "Saved as drafts — find them under My reports → Drafts.",
      );
      queryClient.invalidateQueries({ queryKey: ["excel-history"] });
      queryClient.invalidateQueries({ queryKey: ["daily-reports"] });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 400 && Array.isArray(caught.fields?.issues)) {
        setActionError(
          `Some items still need attention (${(caught.fields.issues as unknown[]).length} blocking). Review the issues list below.`,
        );
        void refetch();
      } else {
        setActionError(caught instanceof ApiError ? caught.detail : "The import failed.");
      }
    } finally {
      setConfirming(false);
    }
  }

  /** Two-step confirm: save drafts, or submit the selected dates for review. */
  function runConfirm(submit: boolean): void {
    if (!preview) return;
    const selected = preview.period.days.filter((day) => day.selected);
    if (submit) {
      const dates = selected.map((day) => formatDate(day.date)).join(", ");
      const noun = selected.length === 1 ? "daily report" : "daily reports";
      const question = `Submit ${selected.length} ${noun} for ${dates}? They will go to your Deputy CSTE for review.`;
      if (!window.confirm(question)) return;
    } else if (!window.confirm("Save these reports as drafts? You can submit them later.")) {
      return;
    }
    void confirmImport(submit);
  }

  async function cancelImport() {
    if (!window.confirm("Cancel this upload? Nothing has been written — you can upload the workbook again.")) {
      return;
    }
    setActionError(null);
    try {
      await api.delete(`/reports/excel/${batchId}/`);
      queryClient.invalidateQueries({ queryKey: ["excel-history"] });
      onExit();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.detail : "Could not cancel the upload.");
    }
  }

  function jumpToRow(rowId: string) {
    setHighlightRow(rowId);
    // Defer so the row is rendered even when a view filter would hide it.
    window.requestAnimationFrame(() => {
      document.getElementById(`excel-row-${rowId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }

  if (isLoading) {
    return (
      <Panel title="Loading review…">
        <TableShell>
          <DataTable headers={["", "Sl", "Description", "Activity", "Scope", "Total"]} minWidth={0}>
            <LoadingRows columns={6} rows={8} />
          </DataTable>
        </TableShell>
      </Panel>
    );
  }

  if (isError) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <Panel title={notFound ? "Import not available" : "Could not load the review"}>
        <EmptyState
          title={notFound ? "This import is no longer available" : "Something went wrong"}
          description={
            notFound
              ? "The batch may have expired (drafts last 24 hours), been cancelled, or belongs to another user."
              : (error as Error)?.message
          }
          action={
            <Button type="button" variant="outline" onClick={onExit}>
              <ArrowLeft className="size-4" />
              Back to upload
            </Button>
          }
        />
      </Panel>
    );
  }

  if (result) {
    return (
      <div className="space-y-4">
        <StepIndicator current={3} />
        <Panel
          title="Import complete"
          description={`${result.batch.filename} · ${result.already_imported ? "already imported" : `${result.imported_entries ?? 0} entries written`}`}
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-5 text-success" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-foreground">
                {result.reports.length} daily report{result.reports.length === 1 ? "" : "s"} linked
                {typeof result.skipped_entries === "number" && result.skipped_entries > 0
                  ? `, ${result.skipped_entries} excluded row${result.skipped_entries === 1 ? "" : "s"} skipped`
                  : ""}
                .
              </p>
              {notice ? (
                <p
                  role="status"
                  className="mt-3 rounded-md border border-[#c9e7d5] bg-[#edf8f1] px-3 py-2 text-[12.5px] text-[#18794e]"
                >
                  {notice}
                </p>
              ) : null}
              <ul className="mt-3 divide-y divide-[#eef1f4] rounded-md border border-border">
                {result.reports.map((report) => (
                  <li key={report.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]">
                    <a
                      href={`/portal/reports/daily/entry?project=${result.batch.project ?? ""}&date=${report.date}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {formatDate(report.date)}
                    </a>
                    <span className="text-muted-foreground">
                      {report.entries} entr{report.entries === 1 ? "y" : "ies"}
                      {report.created ? " · created" : " · updated"}
                    </span>
                    <StatusBadge status={report.status} label={report.status_label} />
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <Button type="button" onClick={onExit}>
                  <Upload className="size-4" />
                  Back to uploads
                </Button>
                <a
                  href="/portal/reports/daily"
                  className={buttonVariants({ variant: "outline" })}
                >
                  View daily reports
                </a>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  if (readonly) {
    return (
      <div className="space-y-4">
        <Panel
          title={readonly.batch.status_label}
          description={`${readonly.batch.filename} · ${readonly.batch.worksheet}`}
          actions={
            <Button type="button" variant="outline" size="sm" onClick={onExit}>
              <ArrowLeft className="size-4" />
              Back
            </Button>
          }
        >
          <dl className="grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Reporting period</dt>
              <dd className="font-medium">
                {formatDate(readonly.batch.reporting_start)} – {formatDate(readonly.batch.reporting_end)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Uploaded</dt>
              <dd className="font-medium">
                {readonly.batch.uploaded_by} · {formatDateTime(readonly.batch.uploaded_at)}
              </dd>
            </div>
          </dl>
          {readonly.reports.length > 0 ? (
            <ul className="mt-3 divide-y divide-[#eef1f4] rounded-md border border-border">
              {readonly.reports.map((report) => (
                <li key={report.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]">
                  <a
                    href={`/portal/reports/daily/entry?project=${readonly.batch.project ?? ""}&date=${report.date}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {formatDate(report.date)}
                  </a>
                  <span className="text-muted-foreground">{report.entries} entries</span>
                  <StatusBadge status={report.status} label={report.status_label} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[12.5px] text-muted-foreground">No daily reports were linked.</p>
          )}
        </Panel>
      </div>
    );
  }

  if (!preview) return null;

  return (
    <div className="space-y-4">
      <StepIndicator current={2} />

      <ActionBar
        preview={preview}
        pending={pending || confirming}
        initOpening={initOpening}
        onInitOpeningChange={setInitOpening}
        onSaveDrafts={() => runConfirm(false)}
        onSubmit={() => runConfirm(true)}
        onCancel={() => void cancelImport()}
        onExit={onExit}
      />

      {actionError ? (
        <p
          role="alert"
          className="rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3 py-2 text-[12.5px] text-[#b42318]"
        >
          {actionError}
        </p>
      ) : null}

      <SummaryPanel preview={preview} onPatch={patch} pending={pending} />

      {preview.issues.length > 0 ? (
        <IssuesPanel issues={preview.issues} onJump={jumpToRow} />
      ) : null}

      {preview.conflict_options.length > 0 ? (
        <ConflictsPanel preview={preview} onPatch={patch} pending={pending} />
      ) : null}

      <RowsPanel
        preview={preview}
        editable={Boolean(editable)}
        pending={pending}
        highlightRow={highlightRow}
        onPatch={patch}
      />

      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 py-2 text-[13.5px] font-medium text-foreground hover:text-primary [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
            aria-hidden
          />
          Manpower and agency details
        </summary>
        <div className="grid gap-4 pt-1 lg:grid-cols-2">
          <ManpowerPanel preview={preview} editable={Boolean(editable)} pending={pending} onPatch={patch} />
          <AgencyPanel preview={preview} editable={Boolean(editable)} pending={pending} onPatch={patch} />
        </div>
      </details>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Header actions + summary metadata                                          */
/* -------------------------------------------------------------------------- */

function ActionBar({
  preview,
  pending,
  initOpening,
  onInitOpeningChange,
  onSaveDrafts,
  onSubmit,
  onCancel,
  onExit,
}: {
  preview: ExcelPreview;
  pending: boolean;
  initOpening: boolean;
  onInitOpeningChange: (value: boolean) => void;
  onSaveDrafts: () => void;
  onSubmit: () => void;
  onCancel: () => void;
  onExit: () => void;
}) {
  const errors = preview.summary.errors;
  const canConfirm = preview.can_confirm && !pending;
  const includedRows = preview.rows.filter((row) => row.include).length;
  const reviewCount = preview.rows.filter((row) => row.status !== "ok").length;

  const selectedDates = preview.period.days.filter((day) => day.selected).map((day) => day.date);
  const existingDates = new Set(preview.existing_reports.map((report) => report.date));
  const reportsToCreate = selectedDates.filter((date) => !existingDates.has(date)).length;
  const reportsKept =
    selectedDates.filter((date) => existingDates.has(date)).length ||
    preview.conflict_options.length;

  const metadata: { label: string; value: React.ReactNode }[] = [
    {
      label: "Workbook",
      value: (
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{preview.batch.filename}</span>
          <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {preview.batch.worksheet}
          </span>
        </span>
      ),
    },
    {
      label: "Matched project",
      value: preview.project ? (
        <span className="font-medium">
          {preview.project.project_code} · {preview.project.project_name}
        </span>
      ) : (
        <span className="text-muted-foreground">Not matched yet</span>
      ),
    },
    {
      label: "Reporting week",
      value: (
        <span className="num font-medium">
          {formatDate(preview.period.start)} – {formatDate(preview.period.end)}
        </span>
      ),
    },
    {
      label: "Activities detected",
      value: <span className="num font-medium">{preview.summary.activities}</span>,
    },
    {
      label: "Days identified",
      value: <span className="num font-medium">{preview.summary.days_total}</span>,
    },
    {
      label: "Rows requiring attention",
      value: (
        <span className={cn("num font-medium", reviewCount > 0 ? "text-critical" : "text-success")}>
          {reviewCount}
        </span>
      ),
    },
  ];

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <Button type="button" variant="outline" size="sm" onClick={onExit}>
          <ArrowLeft className="size-4" />
          Uploads
        </Button>
        <StatusBadge status={preview.batch.status} label={preview.batch.status_label} />
        <div className="min-w-0 flex-1" />

        {preview.can_initialize_opening ? (
          <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <input
              type="checkbox"
              checked={initOpening}
              onChange={(event) => onInitOpeningChange(event.target.checked)}
              className="size-4 accent-primary"
            />
            Initialize opening balances
          </label>
        ) : null}

        <span className="num text-[12px] text-muted-foreground">
          {includedRows} rows · {preview.summary.days_selected} dates ·{" "}
          <span className={errors > 0 ? "font-medium text-critical" : "font-medium text-success"}>
            {errors} blocking
          </span>
        </span>

        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={pending}>
          Cancel upload
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onSaveDrafts}
          disabled={!canConfirm}
          title={errors > 0 ? "Resolve blocking issues first" : undefined}
        >
          Save as drafts
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onSubmit}
          disabled={!canConfirm}
          title={errors > 0 ? "Resolve blocking issues first" : undefined}
        >
          <CheckCircle2 className="size-4" />
          {pending ? "Working…" : "Submit for review"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border px-4 py-2 text-[12px] text-muted-foreground">
        <span>
          Selected dates:{" "}
          <span className="num font-medium text-foreground">{selectedDates.length} days</span>
          {selectedDates.length > 0
            ? ` (${selectedDates.map((date) => formatDateShort(date)).join(", ")})`
            : ""}
        </span>
        <span>
          Daily reports to create:{" "}
          <span className="num font-medium text-foreground">{reportsToCreate}</span>
        </span>
        {reportsKept > 0 ? (
          <span>
            <span className="num font-medium text-foreground">{reportsKept}</span> existing reports
            will be kept
          </span>
        ) : null}
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border px-4 py-2.5">
        {metadata.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-[12px] text-[#68778a]">{item.label}</dt>
            <dd className="text-[13px] text-foreground">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Summary                                                                    */
/* -------------------------------------------------------------------------- */

function SummaryPanel({
  preview,
  onPatch,
  pending,
}: {
  preview: ExcelPreview;
  onPatch: (corrections: ExcelCorrections) => Promise<void>;
  pending: boolean;
}) {
  const { data: projects } = useQuery({
    queryKey: ["excel-projects"],
    queryFn: () => api.get<Project[]>("/projects/", { query: { limit: 300 } }),
    retry: false,
    staleTime: 60_000,
  });

  const projectOptions: Option[] = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const candidate of preview.project_candidates) {
      map.set(candidate.id, `${candidate.project_code} · ${candidate.project_name}`);
    }
    if (preview.project) {
      map.set(preview.project.id, `${preview.project.project_code} · ${preview.project.project_name}`);
    }
    for (const project of projects ?? []) {
      if (!map.has(project.id)) map.set(project.id, `${project.project_code} · ${project.project_name}`);
    }
    return [...map.entries()].map(([value, label]) => ({ value: String(value), label }));
  }, [preview, projects]);

  const days = preview.period.days;
  const selected = days.filter((day) => day.selected).map((day) => day.date);

  function toggleDay(date: string, on: boolean) {
    const next = on ? [...selected, date] : selected.filter((value) => value !== date);
    void onPatch({ selected_dates: next });
  }

  return (
    <Panel
      title="Review settings"
      description={preview.template.title || preview.template.project_identifier}
    >
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label="Project" htmlFor="excel-project">
          <SelectControl
            id="excel-project"
            value={preview.project ? String(preview.project.id) : ""}
            onChange={(value) => void onPatch({ project_id: value ? Number(value) : null })}
            options={projectOptions}
            placeholder={preview.project ? "Matched project" : "Select project…"}
            className="w-72"
            aria-label="Project for this workbook"
          />
        </Field>

        <Field label="Reporting days">
          <div className="flex flex-wrap gap-1.5">
            {days.map((day) => (
              <label
                key={day.date}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[12px]",
                  day.selected
                    ? "border-[#cfdff0] bg-[#eff6fc] text-foreground"
                    : "border-border bg-white text-muted-foreground",
                  pending && "pointer-events-none opacity-60",
                )}
                title={day.reported ? "Values reported in the workbook" : "No values reported"}
              >
                <input
                  type="checkbox"
                  checked={day.selected}
                  onChange={(event) => toggleDay(day.date, event.target.checked)}
                  className="size-3.5 accent-primary"
                />
                <span className="font-medium num">{formatDate(day.date)}</span>
                {day.reported ? <span className="text-success">•</span> : null}
              </label>
            ))}
          </div>
        </Field>

        <dl className="ml-auto flex gap-5 text-[12px]">
          <div>
            <dt className="text-[#68778a]">Matched</dt>
            <dd className="num text-[15px] font-semibold">{preview.summary.activities_matched}</dd>
          </div>
          <div>
            <dt className="text-[#68778a]">Days selected</dt>
            <dd className="num text-[15px] font-semibold">
              {preview.summary.days_selected}/{preview.summary.days_total}
            </dd>
          </div>
        </dl>
      </div>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* Issues                                                                     */
/* -------------------------------------------------------------------------- */

function IssuesPanel({
  issues,
  onJump,
}: {
  issues: ExcelPreview["issues"];
  onJump: (rowId: string) => void;
}) {
  const [open, setOpen] = React.useState(() => issues.some((issue) => issue.severity === "error"));

  const counts = {
    error: issues.filter((issue) => issue.severity === "error").length,
    warning: issues.filter((issue) => issue.severity === "warning").length,
    info: issues.filter((issue) => issue.severity === "info").length,
  };
  const summaryParts = [
    counts.error > 0 ? `${counts.error} blocking` : null,
    counts.warning > 0 ? `${counts.warning} warning${counts.warning === 1 ? "" : "s"}` : null,
    counts.info > 0 ? `${counts.info} note${counts.info === 1 ? "" : "s"}` : null,
  ].filter(Boolean);

  const order = { error: 0, warning: 1, info: 2 } as const;
  const sorted = [...issues].sort((a, b) => order[a.severity] - order[b.severity]);

  return (
    <Panel
      title={
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded text-[13.5px] font-semibold text-foreground hover:text-primary"
        >
          <ChevronRight
            className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-90")}
            aria-hidden
          />
          Issues ({issues.length})
        </button>
      }
      description={open ? "Blocking issues must be resolved before the import can be confirmed." : undefined}
      actions={
        <span className="text-[12px] text-muted-foreground">{summaryParts.join(" · ")}</span>
      }
      bodyClassName="p-0"
    >
      {open ? (
        <ul className="max-h-72 divide-y divide-[#eef1f4] overflow-y-auto">
          {sorted.map((issue, index) => {
            const meta = SEVERITY_META[issue.severity];
            const Icon = meta.icon;
            return (
              <li
                key={`${issue.code}-${issue.row_id ?? issue.source_row ?? index}`}
                className={cn(
                  "flex gap-3 px-4 py-2.5",
                  issue.severity === "error" && "bg-[#FDEFF0]/60",
                  issue.severity === "warning" && "bg-[#FFF6E5]/60",
                )}
              >
                <Icon className={cn("mt-0.5 size-4 shrink-0", meta.className)} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-[12.5px]",
                      issue.severity === "error" ? "text-critical" : "text-foreground",
                    )}
                  >
                    {issue.message}
                  </p>
                  {issue.resolution ? (
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">{issue.resolution}</p>
                  ) : null}
                </div>
                {issue.row_id ? (
                  <button
                    type="button"
                    onClick={() => onJump(issue.row_id as string)}
                    className="shrink-0 text-[12px] font-medium text-primary hover:underline"
                  >
                    Show row
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* Conflicts                                                                  */
/* -------------------------------------------------------------------------- */

function ConflictsPanel({
  preview,
  onPatch,
  pending,
}: {
  preview: ExcelPreview;
  onPatch: (corrections: ExcelCorrections) => Promise<void>;
  pending: boolean;
}) {
  const kept = preview.reconciliation.filter(
    (item) => item.action === "keep_existing" && item.status === "MISSING_IN_UPLOAD",
  );
  return (
    <Panel
      title="Existing reports"
      description="These dates already hold reports that cannot be changed. Keep the stored value or unselect the day."
      bodyClassName="p-0"
    >
      <ul className="divide-y divide-[#eef1f4]">
        {preview.conflict_options.map((conflict) => (
          <li key={conflict.key} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium">{conflict.activity_name}</p>
              <p className="text-[11.5px] text-muted-foreground">
                {formatDate(conflict.date)} · uploaded {conflict.uploaded ?? "—"} vs stored{" "}
                {conflict.existing ?? "—"} ({conflict.report_status})
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => void onPatch({ conflict_resolutions: { [conflict.key]: "keep_existing" } })}
            >
              Keep existing value
            </Button>
          </li>
        ))}
        {kept.map((item) => (
          <li key={`${item.activity_id}|${item.date}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium">{item.activity_name}</p>
              <p className="text-[11.5px] text-muted-foreground">
                {formatDate(item.date)} · keeping stored {item.existing ?? "—"} (imported value {item.uploaded ?? "—"} skipped)
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() =>
                void onPatch({ conflict_resolutions: { [`${item.activity_id}|${item.date}`]: "" } })
              }
            >
              Use uploaded value instead
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* Rows                                                                       */
/* -------------------------------------------------------------------------- */

type RowView = "all" | "review" | "unmatched" | "duplicates";

function RowsPanel({
  preview,
  editable,
  pending,
  highlightRow,
  onPatch,
}: {
  preview: ExcelPreview;
  editable: boolean;
  pending: boolean;
  highlightRow: string | null;
  onPatch: (corrections: ExcelCorrections) => Promise<void>;
}) {
  const activityOptions = React.useMemo(() => preview.activity_candidates, [preview.activity_candidates]);
  const disabled = !editable || pending;
  const [view, setView] = React.useState<RowView>("all");

  function optionsFor(row: ExcelRow): Option[] {
    const map = new Map<number, string>();
    for (const activity of activityOptions) {
      map.set(activity.id, `${activity.activity_code} · ${activity.activity_name} (${activity.unit_symbol})`);
    }
    for (const candidate of row.candidates) {
      if (!map.has(candidate.id)) {
        map.set(candidate.id, `${candidate.activity_code} · ${candidate.activity_name} (${candidate.unit_symbol}) — suggested`);
      }
    }
    if (row.activity_id && !map.has(row.activity_id)) {
      map.set(row.activity_id, `${row.activity_code ?? ""} · ${row.activity_name ?? ""}`.trim());
    }
    return [...map.entries()].map(([value, label]) => ({ value: String(value), label }));
  }

  function patchRow(row: ExcelRow, patch: NonNullable<ExcelCorrections["rows"]>[string]) {
    void onPatch({ rows: { [row.row_id]: patch } });
  }

  const dayCount = preview.period.days.length || 7;
  const rows = preview.rows;

  const views: { key: RowView; label: string; count: number }[] = [
    { key: "all", label: "All rows", count: rows.length },
    { key: "review", label: "Requires review", count: rows.filter((row) => row.status !== "ok").length },
    { key: "unmatched", label: "Unmatched", count: rows.filter((row) => row.activity_id === null).length },
    { key: "duplicates", label: "Duplicates", count: rows.filter((row) => row.duplicate_class !== "").length },
  ];

  const filtered = rows.filter((row) => {
    // Always keep the row targeted by "Show row" visible.
    if (row.row_id === highlightRow) return true;
    if (view === "review") return row.status !== "ok";
    if (view === "unmatched") return row.activity_id === null;
    if (view === "duplicates") return row.duplicate_class !== "";
    return true;
  });

  const headers = [
    "",
    "Sl",
    "Description",
    "Activity match",
    "Scope",
    "Opening",
    ...preview.period.days.map((day, index) => `D${index + 1}`),
    "Total",
    "State",
    "Duplicates",
    "Remarks",
  ];

  return (
    <Panel
      title={`Extracted rows (${rows.length})`}
      description="Edit quantities, map activities and decide which rows to import. Changes save automatically."
      flush
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2">
        {views.map((item) => {
          const active = view === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setView(item.key)}
              aria-pressed={active}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-medium transition-colors",
                active
                  ? "border-[#cfdff0] bg-[#eff6fc] text-[#245f93]"
                  : "border-border-strong bg-white text-foreground hover:bg-[#f4f7fa]",
              )}
            >
              {item.label}
              <span className={cn("num text-[11.5px]", active ? "text-[#245f93]" : "text-muted-foreground")}>
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto">
        <TableShell className="border-0 rounded-none">
          <table className="w-full border-collapse text-[14px]" style={{ minWidth: 1760 }}>
            <thead className="sticky top-0 z-20">
              <tr className="border-b border-border">
                {headers.map((header, index) => (
                  <th
                    key={index}
                    scope="col"
                    className={cn(
                      "bg-secondary px-3 py-3 text-left text-[12.5px] font-medium text-muted-foreground first:pl-5 last:pr-5",
                      index === 0 && "sticky left-0 z-10 border-r border-border",
                    )}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={headers.length}>
                  <EmptyState
                    title="No rows in this view"
                    description="Switch the view filter to see the other extracted rows."
                  />
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr
                  key={row.row_id}
                  id={`excel-row-${row.row_id}`}
                  className={cn(
                    "border-b border-b-[#eef1f4] last:border-0",
                    highlightRow === row.row_id
                      ? "bg-primary/10"
                      : row.status === "error"
                        ? "bg-[#fef1f0]/40"
                        : row.status === "warning"
                          ? "bg-[#fff7e6]/40"
                          : "hover:bg-[#f8fafc]",
                    row.status === "error" && "border-l-2 border-l-[#b42318]",
                    !row.include && "opacity-55",
                  )}
                >
                  <td
                    className={cn(
                      "sticky left-0 z-10 border-r border-border px-2 py-1.5 text-center",
                      highlightRow === row.row_id
                        ? "bg-[#e9eff6]"
                        : row.status === "error"
                          ? "bg-[#fff9f9]"
                          : row.status === "warning"
                            ? "bg-[#fffcf5]"
                            : "bg-white hover:bg-[#f8fafc]",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={row.include}
                      disabled={disabled}
                      onChange={(event) => patchRow(row, { include: event.target.checked })}
                      className="size-3.5 accent-primary"
                      aria-label={`Include row ${row.serial ?? row.source_row}`}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-[12px] text-muted-foreground num">{row.serial ?? "—"}</td>
                  <td className="max-w-56 px-2 py-1.5">
                    <div className="truncate text-[12.5px] font-medium" title={row.description ?? ""}>
                      {row.description ?? "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {row.source_row != null ? `Excel row ${row.source_row}` : "Row —"}
                      {row.unit_hint ? ` · ${row.unit_hint}` : ""}
                      {row.tdc_date ? ` · TDC ${formatDate(row.tdc_date)}` : ""}
                      {row.tdc_text ? ` · ${row.tdc_text}` : ""}
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <SelectControl
                      value={row.activity_id ? String(row.activity_id) : ""}
                      onChange={(value) => patchRow(row, { activity_id: value ? Number(value) : null })}
                      options={optionsFor(row)}
                      placeholder={row.match_status === "unmatched" ? "Unmatched…" : "—"}
                      className={cn("h-7 w-56 text-[12px]", !disabled && "bg-[#f4f8fc]")}
                      aria-label={`Activity for row ${row.serial ?? row.source_row}`}
                    />
                    {row.unit_mismatch ? (
                      <div className="mt-0.5 text-[10.5px] font-medium text-warning">Unit mismatch</div>
                    ) : null}
                  </td>
                  <td className="px-1 py-1.5">
                    <input
                      defaultValue={row.total_scope ?? ""}
                      disabled={disabled}
                      onBlur={(event) => {
                        const value = event.target.value.trim();
                        if (value !== (row.total_scope ?? "")) patchRow(row, { total_scope: value || null });
                      }}
                      className={cn(cellInputClass, "w-16")}
                      aria-label={`Total scope for row ${row.serial ?? row.source_row}`}
                    />
                  </td>
                  <td className="px-1 py-1.5">
                    <input
                      defaultValue={row.opening_cumulative ?? ""}
                      disabled={disabled}
                      onBlur={(event) => {
                        const value = event.target.value.trim();
                        if (value !== (row.opening_cumulative ?? "")) patchRow(row, { opening_cumulative: value || null });
                      }}
                      className={cn(cellInputClass, "w-16")}
                      aria-label={`Opening cumulative for row ${row.serial ?? row.source_row}`}
                    />
                  </td>
                  {row.daily.slice(0, dayCount).map((cell, index) => (
                    <td key={cell.index} className="px-1 py-1.5">
                      <input
                        defaultValue={cell.value ?? ""}
                        disabled={disabled}
                        placeholder="—"
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value !== (cell.value ?? "")) {
                            patchRow(row, { daily: { [String(index)]: value === "" ? null : value } });
                          }
                        }}
                        className={cn(cellInputClass, "w-14")}
                        aria-label={`Day ${index + 1} for row ${row.serial ?? row.source_row}`}
                      />
                    </td>
                  ))}
                  <NumericCell className="px-2 py-1.5 text-[12px]">{row.weekly_total}</NumericCell>
                  <td className="px-2 py-1.5">
                    <span
                      title={
                        row.status === "error"
                          ? "Has blocking issues — see the issues list"
                          : row.status === "warning"
                            ? "Has warnings"
                            : "No issues"
                      }
                      className={cn(
                        "inline-block size-2.5 rounded-full",
                        row.status === "error"
                          ? "bg-critical"
                          : row.status === "warning"
                            ? "bg-warning"
                            : "bg-success",
                      )}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    {row.duplicate_class ? (
                      <div className="space-y-1">
                        <SelectControl
                          value={row.duplicate_resolution}
                          onChange={(value) =>
                            patchRow(row, { duplicate_resolution: value as "" | "use" | "ignore" | "map" })
                          }
                          options={[
                            { value: "", label: "Decide…" },
                            { value: "use", label: "Use this row" },
                            { value: "map", label: "Use & map activity" },
                            { value: "ignore", label: "Ignore this row" },
                          ]}
                          className={cn("h-7 w-36 text-[12px]", !disabled && "bg-[#f4f8fc]")}
                          aria-label={`Duplicate handling for row ${row.serial ?? row.source_row}`}
                        />
                        <div className="text-[10.5px] text-muted-foreground" title={row.duplicate_class}>
                          {DUPLICATE_LABELS[row.duplicate_class] ?? row.duplicate_class}
                          {row.duplicate_with_rows.length > 0
                            ? ` (row ${row.duplicate_with_rows.join(", ")})`
                            : ""}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[11.5px] text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      defaultValue={row.remarks}
                      disabled={disabled}
                      placeholder="—"
                      maxLength={500}
                      onBlur={(event) => {
                        const value = event.target.value;
                        if (value !== row.remarks) patchRow(row, { remarks: value });
                      }}
                      className={cn(cellInputClass, "w-36 px-2 text-left")}
                      aria-label={`Remarks for row ${row.serial ?? row.source_row}`}
                    />
                  </td>
                </tr>
              ))
            )}
            </tbody>
          </table>
        </TableShell>
      </div>
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState title="No activity rows found" description="The sheet did not contain a recognisable item table." />
        </div>
      ) : null}
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* Manpower & agency                                                          */
/* -------------------------------------------------------------------------- */

function ManpowerPanel({
  preview,
  editable,
  pending,
  onPatch,
}: {
  preview: ExcelPreview;
  editable: boolean;
  pending: boolean;
  onPatch: (corrections: ExcelCorrections) => Promise<void>;
}) {
  const disabled = !editable || pending;
  return (
    <Panel title="Manpower" description="Date-level snapshot stored once per report" flush>
      {preview.manpower.length === 0 ? (
        <div className="p-4 text-[12.5px] text-muted-foreground">No manpower block found in the sheet.</div>
      ) : (
        <div className="overflow-x-auto">
          <TableShell className="border-0 rounded-none">
            <DataTable
              headers={["Category", ...preview.period.days.map((_, index) => `D${index + 1}`)]}
              minWidth={640}
            >
              {preview.manpower.map((row) => (
                <tr key={row.category} className="border-b border-b-[#eef1f4] last:border-0">
                  <td className="px-3 py-1.5">
                    <div className="text-[12.5px] font-medium">{row.label}</div>
                    <div className="text-[11px] text-muted-foreground">{row.category}</div>
                  </td>
                  {row.values.map((value, index) => (
                    <td key={index} className="px-1 py-1.5">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        defaultValue={value ?? ""}
                        disabled={disabled}
                        placeholder="—"
                        onBlur={(event) => {
                          const raw = event.target.value.trim();
                          const current = value === null || value === undefined ? "" : String(value);
                          if (raw === current) return;
                          void onPatch({
                            manpower: {
                              [row.category]: { [String(index)]: raw === "" ? null : Number(raw) },
                            },
                          });
                        }}
                        className={cn(cellInputClass, "w-14")}
                        aria-label={`${row.label} day ${index + 1}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </DataTable>
          </TableShell>
        </div>
      )}
    </Panel>
  );
}

function AgencyPanel({
  preview,
  editable,
  pending,
  onPatch,
}: {
  preview: ExcelPreview;
  editable: boolean;
  pending: boolean;
  onPatch: (corrections: ExcelCorrections) => Promise<void>;
}) {
  const disabled = !editable || pending;
  const entries = Object.entries(preview.agency.fields);
  return (
    <Panel title="Agency" description="Extracted from the footer block; phone numbers are split out">
      {entries.length === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">No agency block found in the sheet.</p>
      ) : (
        <div className="space-y-3">
          {entries.map(([key, value]) => (
            <Field
              key={key}
              htmlFor={`agency-${key}`}
              label={key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}
            >
              <input
                id={`agency-${key}`}
                defaultValue={value}
                disabled={disabled}
                maxLength={300}
                onBlur={(event) => {
                  const next = event.target.value;
                  if (next !== value) void onPatch({ agency: { [key]: next } });
                }}
                className="h-8 w-full rounded-md border border-border-strong bg-[#f4f8fc] px-2 text-[12.5px] text-foreground focus:border-[#245f93] focus:outline-none focus:ring-2 focus:ring-[#245f93]/25 disabled:bg-white disabled:text-muted-foreground"
              />
              {preview.agency.parsed[key] ? (
                <span className="mt-0.5 block text-[11px]">
                  {preview.agency.parsed[key].name}
                  {preview.agency.parsed[key].phone ? ` · ${preview.agency.parsed[key].phone}` : ""}
                </span>
              ) : null}
            </Field>
          ))}
        </div>
      )}
    </Panel>
  );
}
