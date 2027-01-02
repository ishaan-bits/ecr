"use client";

import * as React from "react";

/** Loose shape of a Recharts tooltip payload entry (structural, v3-safe). */
export interface ChartTooltipEntry {
  name?: string | number;
  value?: string | number | ReadonlyArray<string | number> | null;
  color?: string;
  fill?: string;
  unit?: React.ReactNode;
  payload?: unknown;
}

export interface ChartTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<ChartTooltipEntry>;
  label?: string | number;
  /** Format each row value; receives the raw value and series name. */
  formatter?: (
    value: string | number | ReadonlyArray<string | number> | null | undefined,
    name: string | number | undefined,
  ) => React.ReactNode;
}

/**
 * Custom Recharts tooltip: a small white card with a label line and rows of
 * colour dot · name · right-aligned tabular value. Works both as
 * `<Tooltip content={<ChartTooltip />} />` and `content={ChartTooltip}`.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  formatter,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="pointer-events-none min-w-[136px] rounded-md border border-border bg-card px-3 py-2 shadow-sm">
      {label !== undefined && label !== "" ? (
        <div className="mb-1 text-[12.5px] font-medium leading-4 text-foreground">
          {label}
        </div>
      ) : null}
      <div className="space-y-0.5">
        {payload.map((entry, index) => (
          <div key={index} className="flex items-center gap-2 text-[13px] leading-5">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: entry.color ?? entry.fill ?? "var(--chart-1)" }}
              aria-hidden
            />
            <span className="min-w-0 truncate text-muted-foreground">
              {entry.name ?? ""}
            </span>
            <span className="ml-auto pl-4 font-medium num text-foreground">
              {formatter
                ? formatter(entry.value, entry.name)
                : (entry.value ?? "—")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
