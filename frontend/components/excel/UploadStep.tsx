"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, History, Loader2, Upload, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { api, ApiError } from "@/lib/api/client";
import type { ExcelHistoryItem, ExcelPreview } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { StepIndicator } from "@/components/excel/ReviewStep";

/** Mirrors EXCEL_IMPORT_MAX_BYTES on the backend (3 MB). */
const MAX_BYTES = 3 * 1024 * 1024;

export function UploadStep({ onUploaded }: { onUploaded: (batchId: number) => void }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const { session } = useAuth();

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: ["excel-history"],
    queryFn: () => api.get<{ results: ExcelHistoryItem[] }>("/reports/excel/", { query: { limit: 15 } }),
    retry: false,
  });

  function pickFile(next: File | null) {
    setError(null);
    if (!next) {
      setFile(null);
      return;
    }
    const name = next.name.toLowerCase();
    if (!name.endsWith(".xlsx")) {
      setError("Only .xlsx workbooks are supported. Export the sheet as .xlsx and try again.");
      setFile(null);
      return;
    }
    if (name.endsWith(".xlsm") || name.endsWith(".xls")) {
      setError("Macro-enabled (.xlsm) and legacy (.xls) files are not accepted. Save as .xlsx.");
      setFile(null);
      return;
    }
    if (next.size > MAX_BYTES) {
      setError("The workbook is larger than 3 MB. Split or flatten the sheet and try again.");
      setFile(null);
      return;
    }
    setFile(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) {
      setError("Choose a workbook to upload.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await api.upload<ExcelPreview>("/reports/excel/preview/", form);
      onUploaded(result.batch.id);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.detail : "The upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const rows = history?.results ?? [];
  const workspaceProject = session?.workspace?.project_code
    ? `${session.workspace.project_code} — ${session.workspace.project_name ?? ""}`.trim()
    : null;

  function clearFile() {
    setFile(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-4">
      <StepIndicator current={1} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <Panel
          title="Upload Excel report"
          description="Select your completed progress sheet to fill the report automatically."
        >
          <form onSubmit={submit} className="space-y-4">
            {workspaceProject ? (
              <p className="text-[12.5px] text-muted-foreground">
                Project: <span className="font-medium text-foreground">{workspaceProject}</span>
              </p>
            ) : null}

            <label
              htmlFor="excel-file"
              className="flex h-[150px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-secondary px-6 text-center transition-colors hover:border-primary/50 hover:bg-muted"
            >
              <FileSpreadsheet className="size-7 text-primary" aria-hidden />
              <span className="text-[13px] font-medium text-foreground">
                Choose an .xlsx workbook
              </span>
              <span className="text-[12px] text-muted-foreground">
                Up to 3 MB · first worksheet named DPR*
              </span>
              <input
                ref={inputRef}
                id="excel-file"
                type="file"
                accept=".xlsx"
                className="sr-only"
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              />
            </label>

            {file ? (
              <div className="flex items-center gap-3 rounded-md border border-border bg-secondary px-3 py-2">
                <FileSpreadsheet className="size-4 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-foreground" title={file.name}>
                    {file.name}
                  </div>
                  <div className="num text-[11.5px] text-muted-foreground">
                    {(file.size / 1024).toFixed(0)} KB ready to upload
                  </div>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={clearFile}>
                  <X className="size-3.5" /> Remove
                </Button>
              </div>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3 py-2 text-[12.5px] text-[#b42318]"
              >
                {error}
              </p>
            ) : null}

            <div className="flex items-center gap-2">
              <Button type="submit" disabled={!file || busy}>
                {busy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
                {busy ? "Uploading…" : "Upload and preview"}
              </Button>
            </div>
          </form>
        </Panel>

        <Panel
          title="Recent imports"
          description="Your last 15 uploads"
          actions={<History className="size-3.5 text-muted-foreground" aria-hidden />}
        >
          {rows.length === 0 && !historyLoading ? (
            <EmptyState
              title="No imports yet"
              description="Uploaded workbooks appear here with their review status."
            />
          ) : (
            <TableShell>
              <DataTable headers={["Workbook", "Uploaded", "Status", ""]} minWidth={0}>
                {historyLoading ? (
                  <LoadingRows columns={4} rows={4} />
                ) : (
                  rows.map((item) => (
                    <tr key={item.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f8fafc]">
                      <td className="px-2 py-2">
                        <div className="max-w-44 truncate text-[12.5px] font-medium">{item.filename}</div>
                        <div className="text-[11.5px] text-muted-foreground">
                          {formatDate(item.reporting_start)}
                          {item.reporting_end ? ` – ${formatDate(item.reporting_end)}` : ""}
                        </div>
                        {item.project ? (
                          <div className="num text-[11px] text-muted-foreground">
                            {item.project.project_code}
                          </div>
                        ) : null}
                      </td>
                      <TextCell className="text-[11.5px] text-muted-foreground">
                        <span className="num block">{formatDate(item.uploaded_at)}</span>
                        <span className="num block text-[11px]">
                          {new Date(item.uploaded_at).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </TextCell>
                      <TextCell>
                        <StatusBadge status={item.status} label={item.status_label} />
                      </TextCell>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onUploaded(item.id)}
                          className="text-[12px] font-medium text-primary hover:underline"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </DataTable>
            </TableShell>
          )}
          <p className="mt-3 text-[11.5px] text-muted-foreground">
            Draft reviews expire after 24 hours. Imported batches stay as read-only history.
          </p>
        </Panel>
      </div>
    </div>
  );
}
