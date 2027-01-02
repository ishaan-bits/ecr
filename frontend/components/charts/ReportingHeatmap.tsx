"use client";

import * as React from "react";
import { cn } from "cn";
import { ChartEmptyState, ChartSkeleton } from "./ChartSkeleton";
import { ChartLegend, type ChartLegendItem } from "./ChartLegend";

export type HeatCellState = "complete" | "partial" | "pending" | "missing" | "none";

export interface HeatCell {
  state: HeatCellState;
  /** Optional detail for the tooltip/aria summary, e.g. "18/20 reported". */
  detail?: string;
}

export interface HeatRow {
  id: string;
  name: string;
  code: string;
  cells: Record<string, HeatCell>;
}

export interface ReportingHeatmapProps {
  /** Column dates (ISO), ordered. */
  dates: string[];
  rows: HeatRow[];
  onCellClick?: (rowId: string, date: string) => void;
  /** Custom tooltip text; falls back to code · date · state. */
  cellTitle?: (rowId: string, date: string) => string;
  className?: string;
  loading?: boolean;
  emptyText?: string;
}

/** Solid, muted fills — legible at 32px without reading as decoration. */
export const HEAT_STATE_COLORS: Record<HeatCellState, string> = {
  complete: "#16805b",
  partial: "#6e9fd0",
  pending: "#d99a32",
  missing: "#d65355",
  none: "#e7ecf2",
};

const STATE_LABELS: Record<HeatCellState, string> = {
  complete: "Complete",
  partial: "Partial",
  pending: "Pending",
  missing: "Missing",
  none: "No data",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDayMonth(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/**
 * Calendar-style reporting grid: one row per division, one column per day.
 * Cells are buttons (or labelled swatches without a handler) with a native
 * `title` plus an aria summary; the legend below is the accessible table-ish
 * key. Horizontal scroll keeps it usable on narrow screens.
 */
export function ReportingHeatmap({
  dates,
  rows,
  onCellClick,
  cellTitle,
  className,
  loading,
  emptyText,
}: ReportingHeatmapProps) {
  if (loading) {
    return <ChartSkeleton rows={Math.max(3, Math.min(rows.length || 4, 6))} className={className} />;
  }

  if (dates.length === 0 || rows.length === 0) {
    return <ChartEmptyState text={emptyText} className={className} />;
  }

  // Show a header label only every nth column to avoid crowding.
  const step = Math.max(1, Math.ceil(dates.length / 12));

  const summaryFor = (row: HeatRow, date: string): string => {
    if (cellTitle) return cellTitle(row.id, date);
    const cell = row.cells[date];
    const state = cell ? STATE_LABELS[cell.state] : "No entry";
    return `${row.code} · ${formatDayMonth(date)}: ${state}${cell?.detail ? ` (${cell.detail})` : ""}`;
  };

  const legendItems: ChartLegendItem[] = (
    ["complete", "partial", "pending", "missing", "none"] as HeatCellState[]
  ).map((state) => ({
    key: state,
    label: STATE_LABELS[state],
    color: HEAT_STATE_COLORS[state],
  }));

  return (
    <div className={cn("w-full", className)}>
      <div className="w-full overflow-x-auto pb-1">
        <div className="min-w-max">
          {/* Column headers */}
          <div className="flex items-end gap-1">
            <div className="w-[168px] shrink-0" aria-hidden />
            {dates.map((date, index) => (
              <div
                key={date}
                className="w-8 shrink-0 text-center text-[11px] leading-4 text-muted-foreground"
              >
                {index % step === 0 ? formatDayMonth(date) : ""}
              </div>
            ))}
          </div>

          {/* Rows */}
          <div className="mt-1.5 space-y-1">
            {rows.map((row) => (
              <div key={row.id} className="flex items-center gap-1">
                <div className="flex w-[168px] shrink-0 items-baseline gap-1.5 pr-2">
                  <span className="shrink-0 text-[12.5px] font-semibold text-foreground">
                    {row.code}
                  </span>
                  <span className="truncate text-[12.5px] text-muted-foreground" title={row.name}>
                    {row.name}
                  </span>
                </div>
                {dates.map((date) => {
                  const cell = row.cells[date];
                  const summary = summaryFor(row, date);
                  if (!cell) {
                    // Future / not yet due — keeps the grid aligned.
                    return (
                      <span
                        key={date}
                        className="h-8 w-8 shrink-0"
                        aria-hidden
                        title={summary}
                      />
                    );
                  }
                  const style = {
                    backgroundColor:
                      HEAT_STATE_COLORS[cell.state] ?? HEAT_STATE_COLORS.none,
                  };
                  const classes =
                    "h-8 w-8 shrink-0 rounded-sm transition-transform duration-[140ms] hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
                  if (onCellClick) {
                    return (
                      <button
                        key={date}
                        type="button"
                        style={style}
                        className={classes}
                        title={summary}
                        aria-label={summary}
                        onClick={() => onCellClick(row.id, date)}
                      />
                    );
                  }
                  return (
                    <span
                      key={date}
                      role="img"
                      style={style}
                      className={classes}
                      title={summary}
                      aria-label={summary}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <ChartLegend items={legendItems} className="mt-3" aria-label="Cell states" />
    </div>
  );
}
