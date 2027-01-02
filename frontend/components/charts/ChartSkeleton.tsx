"use client";

import * as React from "react";
import { BarChart3 } from "lucide-react";
import { cn } from "cn";

/**
 * Shimmer placeholder shaped like a chart: a title bar plus a few bar rows
 * (mirrors `HorizontalBars`). Uses the `.skeleton` shimmer from globals.css.
 */
export function ChartSkeleton({
  height = 260,
  rows = 4,
  className,
}: {
  /** Overall block height in px (or any CSS length). */
  height?: number | string;
  /** Number of placeholder bar rows. */
  rows?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("w-full", className)}
      style={{ minHeight: height }}
      aria-hidden
    >
      <div className="skeleton h-3.5 w-40 rounded" />
      <div className="mt-5 space-y-4">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="flex items-center gap-3">
            <div className="skeleton h-3 w-24 shrink-0 rounded" />
            <div className="skeleton h-2.5 min-w-0 flex-1 rounded-full" />
            <div className="skeleton h-3 w-9 shrink-0 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Inline empty state for charts: muted icon + one line of text, never a
 * full-page error treatment.
 */
export function ChartEmptyState({
  text = "No data for the selected filters.",
  height,
  className,
}: {
  text?: string;
  /** Optional min-height so the panel does not collapse when empty. */
  height?: number | string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-6 py-10 text-center",
        className,
      )}
      style={height !== undefined ? { minHeight: height } : undefined}
    >
      <BarChart3 className="size-5 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      <p className="text-[13px] leading-5 text-muted-foreground">{text}</p>
    </div>
  );
}
