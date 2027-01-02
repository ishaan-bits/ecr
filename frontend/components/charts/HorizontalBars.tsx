"use client";

import * as React from "react";
import { cn } from "cn";
import { ChartEmptyState, ChartSkeleton } from "./ChartSkeleton";
import { CHART_TOKENS } from "./palette";

export interface HorizontalBarDatum {
  key: string;
  label: string;
  value: number;
  /** Secondary line under the label, e.g. "3 projects · 1 delayed". */
  meta?: React.ReactNode;
  /** Makes the row a link (renders an <a>). */
  href?: string;
  /** Makes the row a button (ignored when href is set). */
  onRowClick?: () => void;
  /** Defaults to the primary chart colour. */
  color?: string;
}

export interface HorizontalBarsProps {
  data: HorizontalBarDatum[];
  /** Scale maximum; defaults to the highest value. */
  max?: number;
  /** Suffix appended to values, e.g. "%". */
  unitLabel?: string;
  /** When given, a small sort select renders above the rows. */
  sortOptions?: string[];
  sortValue?: string;
  onSortChange?: (value: string) => void;
  valueFormatter?: (value: number) => React.ReactNode;
  loading?: boolean;
  emptyText?: string;
  className?: string;
}

function prettify(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/[_-]+/g, " ");
}

/**
 * Horizontal bar list without Recharts: precise label-at-end layout, one
 * focusable row per datum (link/button/plain div) and animated fills.
 */
export function HorizontalBars({
  data,
  max,
  unitLabel = "%",
  sortOptions,
  sortValue,
  onSortChange,
  valueFormatter,
  loading,
  emptyText,
  className,
}: HorizontalBarsProps) {
  const [mounted, setMounted] = React.useState(false);
  const [internalSort, setInternalSort] = React.useState(
    sortValue ?? sortOptions?.[0] ?? "",
  );

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  if (loading) {
    return <ChartSkeleton rows={Math.max(3, Math.min(data.length || 4, 6))} className={className} />;
  }

  if (data.length === 0) {
    return <ChartEmptyState text={emptyText} className={className} />;
  }

  const scaleMax =
    max ?? Math.max(...data.map((row) => row.value), 1);

  const activeSort = sortValue ?? internalSort;

  const list = (
    <div className="space-y-1.5">
      {data.map((row) => {
        const pct =
          scaleMax > 0
            ? Math.max(0, Math.min(100, (row.value / scaleMax) * 100))
            : 0;
        const display = valueFormatter
          ? valueFormatter(row.value)
          : `${row.value}${unitLabel}`;
        const content = (
          <>
            <div className="w-[140px] min-w-0 shrink-0">
              <div className="truncate text-[14px] leading-5 text-foreground" title={row.label}>
                {row.label}
              </div>
              {row.meta ? (
                <div className="truncate text-[12px] leading-4 text-muted-foreground">
                  {row.meta}
                </div>
              ) : null}
            </div>
            <div
              className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full"
              style={{ backgroundColor: CHART_TOKENS.track }}
              role="presentation"
            >
              <div
                className="h-full rounded-full transition-[width] duration-[400ms] ease-[var(--ease-out-quart)]"
                style={{
                  width: `${mounted ? pct : 0}%`,
                  backgroundColor: row.color ?? "var(--chart-1)",
                }}
              />
            </div>
            <div className="w-[68px] shrink-0 text-right text-[13px] font-medium num text-foreground">
              {display}
            </div>
          </>
        );
        const rowClass =
          "flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors duration-[140ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
        if (row.href) {
          return (
            <a key={row.key} href={row.href} className={cn(rowClass, "hover:bg-secondary")}>
              {content}
            </a>
          );
        }
        if (row.onRowClick) {
          return (
            <button
              key={row.key}
              type="button"
              onClick={row.onRowClick}
              className={cn(rowClass, "hover:bg-secondary")}
            >
              {content}
            </button>
          );
        }
        return (
          <div key={row.key} className={cn(rowClass, "hover:bg-secondary/60")}>
            {content}
          </div>
        );
      })}
    </div>
  );

  if (!sortOptions || sortOptions.length === 0) {
    return <div className={cn("w-full", className)}>{list}</div>;
  }

  return (
    <div className={cn("w-full", className)}>
      <div className="mb-2.5 flex justify-end">
        <select
          aria-label="Sort"
          className="h-8 cursor-pointer rounded-md border border-border-strong bg-card px-2 text-[12.5px] text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          value={activeSort}
          onChange={(event) => {
            setInternalSort(event.target.value);
            onSortChange?.(event.target.value);
          }}
        >
          {sortOptions.map((option) => (
            <option key={option} value={option}>
              {prettify(option)}
            </option>
          ))}
        </select>
      </div>
      {list}
    </div>
  );
}
