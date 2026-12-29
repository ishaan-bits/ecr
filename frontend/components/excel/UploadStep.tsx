"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, History, Upload } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { ExcelHistoryItem, ExcelPreview } from "@/lib/api/types";
import { formatDate, formatDateTime } from "@/lib/format";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";

/** Mirrors EXCEL_IMPORT_MAX_BYTES on the backend (3 MB). */
const MAX_BYTES = 3 * 1024 * 1024;

export function UploadStep({ onUploaded }: { onUploaded: (batchId: number) => void }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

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

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Panel
        title="Upload workbook"
        description="The departmental Daily/Weekly Progress sheet (.xlsx). Nothing is written until you review and confirm."
      >
        <form onSubmit={submit} className="space-y-4">
          <label
            htmlFor="excel-file"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[4px] border border-dashed border-border bg-[#f7f9fb] px-6 py-10 text-center hover:border-primary/60 hover:bg-muted"
          >
            <FileSpreadsheet className="size-8 text-primary" aria-hidden />
            <span className="text-[13px] font-medium text-foreground">
              {file ? file.name : "Choose an .xlsx workbook"}
            </span>
            <span className="text-[12px] text-muted-foreground">
              {file
                ? `${(file.size / 1024).toFixed(0)} KB ready to upload`
                : "Up to 3 MB · first worksheet named DPR* is read"}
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

          {error ? (
            <p role="alert" className="rounded-[3px] border border-destructive/40 bg-destructive/5 px-3 py-2 text-[12.5px] text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={!file || busy}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3.5 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="size-4" />
              {busy ? "Uploading…" : "Upload & review"}
            </button>
            {file ? (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setError(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
                className="h-8 rounded-[3px] px-2.5 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
              >
                Clear
              </button>
            ) : null}
          </div>

          <ol className="space-y-1.5 border-t border-border pt-3 text-[12px] text-muted-foreground">
            <li>1. Upload the filled sheet — rows, dates and manpower are extracted automatically.</li>
            <li>2. Review the extracted rows, map activities and resolve every blocking issue.</li>
            <li>3. Confirm — draft daily reports are created for the selected dates only.</li>
          </ol>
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
                  <tr key={item.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                    <td className="px-2 py-2">
                      <div className="max-w-44 truncate text-[12.5px] font-medium">{item.filename}</div>
                      <div className="text-[11.5px] text-muted-foreground">
                        {formatDate(item.reporting_start)}
                        {item.reporting_end ? ` – ${formatDate(item.reporting_end)}` : ""}
                      </div>
                    </td>
                    <TextCell className="num text-[12px] text-muted-foreground">
                      {formatDateTime(item.uploaded_at)}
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
  );
}
