"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, Info, Upload, XCircle } from "lucide-react";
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
import { formatDate, formatDateTime } from "@/lib/format";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows, SelectControl } from "@/components/shared/Controls";
import { DataTable, TableShell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { cn } from "cn";

type Props = { batchId: number; onExit: () => void };

const SEVERITY_META = {
  error: { icon: XCircle, className: "text-destructive", label: "Blocking" },
  warning: { icon: AlertTriangle, className: "text-amber-600", label: "Warning" },
  info: { icon: Info, className: "text-sky-600", label: "Note" },
} as const;

const DUPLICATE_LABELS: Record<string, string> = {
  serial_conflict: "Same serial with a different activity",
  quantity_conflict: "Quantities conflict with another row",
  exact: "Exact repeat of an earlier row",
  repeated_serial: "Serial number already used",
  similar: "Similar description",
  incomplete: "Row is incomplete",
};

export function ReviewStep({ batchId, onExit }: Props) {
  const queryClient = useQueryClient();
  const [pending, setPending] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [initOpening, setInitOpening] = React.useState(false);
  const [result, setResult] = React.useState<ExcelConfirmResult | null>(null);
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

  async function confirmImport() {
    setConfirming(true);
    setActionError(null);
    try {
      const outcome = await api.post<ExcelConfirmResult>(`/reports/excel/${batchId}/confirm/`, {
        initialize_opening: initOpening,
      });
      setResult(outcome);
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
    document.getElementById(`excel-row-${rowId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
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
            <button
              type="button"
              onClick={onExit}
              className="h-8 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
            >
              Back to upload
            </button>
          }
        />
      </Panel>
    );
  }

  if (result) {
    return (
      <div className="space-y-4">
        <Panel
          title="Import complete"
          description={`${result.batch.filename} · ${result.already_imported ? "already imported" : `${result.imported_entries ?? 0} entries written`}`}
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-5 text-emerald-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-foreground">
                {result.reports.length} daily report{result.reports.length === 1 ? "" : "s"} linked
                {typeof result.skipped_entries === "number" && result.skipped_entries > 0
                  ? `, ${result.skipped_entries} excluded row${result.skipped_entries === 1 ? "" : "s"} skipped`
                  : ""}
                .
              </p>
              <ul className="mt-3 divide-y divide-[#eef1f4] rounded-[3px] border border-border">
                {result.reports.map((report) => (
                  <li key={report.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]">
                    <span className="font-medium">{formatDate(report.date)}</span>
                    <span className="text-muted-foreground">
                      {report.entries} entr{report.entries === 1 ? "y" : "ies"}
                      {report.created ? " · created" : " · updated"}
                    </span>
                    <StatusBadge status={report.status} label={report.status_label} />
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <a
                  href="/portal/reports/daily"
                  className="inline-flex h-8 items-center rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90"
                >
                  View daily reports
                </a>
                <button
                  type="button"
                  onClick={onExit}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
                >
                  <Upload className="size-4" />
                  Import another workbook
                </button>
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
            <button
              type="button"
              onClick={onExit}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
            >
              <ArrowLeft className="size-4" />
              Back
            </button>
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
            <ul className="mt-3 divide-y divide-[#eef1f4] rounded-[3px] border border-border">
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
      <ActionBar
        preview={preview}
        pending={pending || confirming}
        initOpening={initOpening}
        onInitOpeningChange={setInitOpening}
        onConfirm={() => void confirmImport()}
        onCancel={() => void cancelImport()}
        onExit={onExit}
      />

      {actionError ? (
        <p
          role="alert"
          className="rounded-[3px] border border-destructive/40 bg-destructive/5 px-3 py-2 text-[12.5px] text-destructive"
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

      <div className="grid gap-4 lg:grid-cols-2">
        <ManpowerPanel preview={preview} editable={Boolean(editable)} pending={pending} onPatch={patch} />
        <AgencyPanel preview={preview} editable={Boolean(editable)} pending={pending} onPatch={patch} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Header actions                                                             */
/* -------------------------------------------------------------------------- */

function ActionBar({
  preview,
  pending,
  initOpening,
  onInitOpeningChange,
  onConfirm,
  onCancel,
  onExit,
}: {
  preview: ExcelPreview;
  pending: boolean;
  initOpening: boolean;
  onInitOpeningChange: (value: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onExit: () => void;
}) {
  const errors = preview.summary.errors;
  const canConfirm = preview.can_confirm && !pending;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[4px] border border-border bg-card px-4 py-3">
      <button
        type="button"
        onClick={onExit}
        className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
      >
        <ArrowLeft className="size-4" />
        Uploads
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[13px] font-semibold">{preview.batch.filename}</span>
          <span className="rounded-[3px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {preview.batch.worksheet}
          </span>
          <StatusBadge status={preview.batch.status} label={preview.batch.status_label} />
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11.5px] text-muted-foreground">
          <span>
            {formatDate(preview.period.start)} – {formatDate(preview.period.end)}
          </span>
          <span className={cn(errors > 0 ? "font-medium text-destructive" : "text-emerald-600")}>
            {errors > 0 ? `${errors} blocking issue${errors === 1 ? "" : "s"}` : "No blocking issues"}
          </span>
          {preview.summary.warnings > 0 ? <span>{preview.summary.warnings} warnings</span> : null}
        </div>
      </div>

      {preview.can_initialize_opening ? (
        <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <input
            type="checkbox"
            checked={initOpening}
            onChange={(event) => onInitOpeningChange(event.target.checked)}
            className="size-3.5 accent-primary"
          />
          Initialize opening balances
        </label>
      ) : null}

      <button
        type="button"
        onClick={onCancel}
        disabled={pending}
        className="h-8 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
      >
        Cancel upload
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={!canConfirm}
        title={errors > 0 ? "Resolve blocking issues first" : undefined}
        className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3.5 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <CheckCircle2 className="size-4" />
        {pending ? "Working…" : "Confirm import"}
      </button>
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
        <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
          Project
          <SelectControl
            value={preview.project ? String(preview.project.id) : ""}
            onChange={(value) => void onPatch({ project_id: value ? Number(value) : null })}
            options={projectOptions}
            placeholder={preview.project ? "Matched project" : "Select project…"}
            className="w-72"
            aria-label="Project for this workbook"
          />
        </label>

        <div className="flex flex-col gap-1 text-[12px] text-muted-foreground">
          Reporting days
          <div className="flex flex-wrap gap-1.5">
            {days.map((day) => (
              <label
                key={day.date}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[12px]",
                  day.selected
                    ? "border-primary/50 bg-primary/5 text-foreground"
                    : "border-border bg-white text-muted-foreground",
                  pending && "pointer-events-none opacity-60",
                )}
                title={day.reported ? "Values reported in the workbook" : "No values reported"}
              >
                <input
                  type="checkbox"
                  checked={day.selected}
                  onChange={(event) => toggleDay(day.date, event.target.checked)}
                  className="size-3 accent-primary"
                />
                <span className="font-medium">{formatDate(day.date)}</span>
                {day.reported ? <span className="text-emerald-600">•</span> : null}
              </label>
            ))}
          </div>
        </div>

        <dl className="ml-auto flex gap-5 text-[12px]">
          <div>
            <dt className="text-muted-foreground">Rows</dt>
            <dd className="text-[15px] font-semibold">{preview.summary.activities}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Matched</dt>
            <dd className="text-[15px] font-semibold">{preview.summary.activities_matched}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Days selected</dt>
            <dd className="text-[15px] font-semibold">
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
  const order = { error: 0, warning: 1, info: 2 } as const;
  const sorted = [...issues].sort((a, b) => order[a.severity] - order[b.severity]);
  return (
    <Panel
      title={`Issues (${issues.length})`}
      description="Blocking issues must be resolved before the import can be confirmed."
      bodyClassName="p-0"
    >
      <ul className="max-h-72 divide-y divide-[#eef1f4] overflow-y-auto">
        {sorted.map((issue, index) => {
          const meta = SEVERITY_META[issue.severity];
          const Icon = meta.icon;
          return (
            <li key={`${issue.code}-${issue.row_id ?? issue.source_row ?? index}`} className="flex gap-3 px-4 py-2.5">
              <Icon className={cn("mt-0.5 size-4 shrink-0", meta.className)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] text-foreground">{issue.message}</p>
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
            <button
              type="button"
              disabled={pending}
              onClick={() => void onPatch({ conflict_resolutions: { [conflict.key]: "keep_existing" } })}
              className="h-7 rounded-[3px] border border-border bg-white px-2.5 text-[12px] font-medium hover:bg-muted disabled:opacity-50"
            >
              Keep existing value
            </button>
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
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                void onPatch({ conflict_resolutions: { [`${item.activity_id}|${item.date}`]: "" } })
              }
              className="h-7 rounded-[3px] border border-border bg-white px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              Use uploaded value instead
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* Rows                                                                       */
/* -------------------------------------------------------------------------- */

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

  return (
    <Panel
      title={`Extracted rows (${preview.rows.length})`}
      description="Edit quantities, map activities and decide which rows to import. Changes save automatically."
      flush
    >
      <div className="overflow-x-auto">
        <TableShell>
          <DataTable
            headers={[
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
            ]}
            minWidth={1760}
          >
            {preview.rows.map((row) => (
              <tr
                key={row.row_id}
                id={`excel-row-${row.row_id}`}
                className={cn(
                  "border-b border-[#eef1f4] last:border-0",
                  highlightRow === row.row_id ? "bg-primary/10" : "hover:bg-[#f7f9fb]",
                  !row.include && "opacity-55",
                )}
              >
                <td className="px-2 py-1.5 text-center">
                  <input
                    type="checkbox"
                    checked={row.include}
                    disabled={disabled}
                    onChange={(event) => patchRow(row, { include: event.target.checked })}
                    className="size-3.5 accent-primary"
                    aria-label={`Include row ${row.serial ?? row.source_row}`}
                  />
                </td>
                <td className="px-2 py-1.5 text-[12px] text-muted-foreground">{row.serial ?? "—"}</td>
                <td className="max-w-56 px-2 py-1.5">
                  <div className="truncate text-[12.5px] font-medium" title={row.description ?? ""}>
                    {row.description ?? "—"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Row {row.source_row ?? "—"}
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
                    className="h-7 w-56 text-[12px]"
                    aria-label={`Activity for row ${row.serial ?? row.source_row}`}
                  />
                  {row.unit_mismatch ? (
                    <div className="mt-0.5 text-[10.5px] font-medium text-amber-600">Unit mismatch</div>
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
                    className="h-7 w-16 rounded-[3px] border border-input bg-white px-1.5 text-right text-[12px] focus:border-primary focus:outline-none disabled:bg-muted"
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
                    className="h-7 w-16 rounded-[3px] border border-input bg-white px-1.5 text-right text-[12px] focus:border-primary focus:outline-none disabled:bg-muted"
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
                      className="h-7 w-14 rounded-[3px] border border-input bg-white px-1.5 text-right text-[12px] focus:border-primary focus:outline-none disabled:bg-muted"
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
                      row.status === "error" ? "bg-destructive" : row.status === "warning" ? "bg-amber-500" : "bg-emerald-500",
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
                        className="h-7 w-36 text-[12px]"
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
                    className="h-7 w-36 rounded-[3px] border border-input bg-white px-1.5 text-[12px] focus:border-primary focus:outline-none disabled:bg-muted"
                    aria-label={`Remarks for row ${row.serial ?? row.source_row}`}
                  />
                </td>
              </tr>
            ))}
          </DataTable>
        </TableShell>
      </div>
      {preview.rows.length === 0 ? (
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
          <TableShell>
            <DataTable
              headers={["Category", ...preview.period.days.map((_, index) => `D${index + 1}`)]}
              minWidth={640}
            >
              {preview.manpower.map((row) => (
                <tr key={row.category} className="border-b border-[#eef1f4] last:border-0">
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
                        className="h-7 w-14 rounded-[3px] border border-input bg-white px-1.5 text-right text-[12px] focus:border-primary focus:outline-none disabled:bg-muted"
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
            <label key={key} className="block text-[12px] text-muted-foreground">
              {key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}
              <input
                defaultValue={value}
                disabled={disabled}
                maxLength={300}
                onBlur={(event) => {
                  const next = event.target.value;
                  if (next !== value) void onPatch({ agency: { [key]: next } });
                }}
                className="mt-1 h-8 w-full rounded-[3px] border border-input bg-white px-2 text-[12.5px] text-foreground focus:border-primary focus:outline-none disabled:bg-muted"
              />
              {preview.agency.parsed[key] ? (
                <span className="mt-0.5 block text-[11px]">
                  {preview.agency.parsed[key].name}
                  {preview.agency.parsed[key].phone ? ` · ${preview.agency.parsed[key].phone}` : ""}
                </span>
              ) : null}
            </label>
          ))}
        </div>
      )}
    </Panel>
  );
}
