"use client";

import * as React from "react";
import { cn } from "cn";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { ChartEmptyState, ChartSkeleton } from "./ChartSkeleton";

export interface TimelineItem {
  id: string;
  label: string;
  sublabel?: string;
  /** ISO date of the deadline. */
  date: string;
  /** Days from today: negative = overdue, 0 = due today. */
  days_remaining: number;
  progress?: number | null;
  status?: string;
}

export interface DeadlineTimelineProps {
  items: TimelineItem[];
  onOpen?: (id: string) => void;
  /** Forward window in days (the overdue lane is fixed at ~22% of the strip). */
  horizonDays?: number;
  className?: string;
  loading?: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDayMonthYear(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

const OVERDUE_PCT = 22; // today line sits here; overdue lane is to its left

function markerLeft(days: number, horizonDays: number): number {
  if (days < 0) {
    const ratio = Math.min(Math.abs(days) / 14, 1);
    return 4 + ratio * (OVERDUE_PCT - 8);
  }
  const ratio = Math.min(days / Math.max(horizonDays, 1), 1);
  return OVERDUE_PCT + ratio * (97 - OVERDUE_PCT);
}

/**
 * Compact deadline list with a thin axis strip on top: markers positioned
 * by date (overdue lane left of today), then one row per item with date,
 * days pill, label and optional progress. Pure divs, max 8 rows.
 */
export function DeadlineTimeline({
  items,
  onOpen,
  horizonDays = 30,
  className,
  loading,
}: DeadlineTimelineProps) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  if (loading) {
    return <ChartSkeleton rows={3} className={className} />;
  }

  if (items.length === 0) {
    return <ChartEmptyState text="No upcoming deadlines." className={className} />;
  }

  const visible = [...items]
    .sort((a, b) => a.days_remaining - b.days_remaining)
    .slice(0, 8);
  const hidden = items.length - visible.length;

  return (
    <div className={cn("w-full", className)}>
      {/* Axis strip: baseline, today line, markers */}
      <div className="relative mb-2 h-7" aria-hidden>
        <div className="absolute inset-x-0 bottom-0 h-px bg-border" />
        <div
          className="absolute top-0 bottom-0 w-px bg-border-strong"
          style={{ left: `${OVERDUE_PCT}%` }}
        />
        <span
          className="absolute top-0 -translate-x-1/2 text-[10.5px] leading-3 text-muted-foreground"
          style={{ left: `${OVERDUE_PCT}%` }}
        >
          Today
        </span>
        {visible.map((item) => {
          const overdue = item.days_remaining < 0;
          const soon = item.days_remaining >= 0 && item.days_remaining < 7;
          const color = overdue ? "#c43d43" : soon ? "#d99a32" : "#2b6cb0";
          return (
            <span
              key={item.id}
              className="absolute bottom-0 size-2 -translate-x-1/2 translate-y-1/2 rounded-full transition-[left] duration-[400ms] ease-[var(--ease-out-quart)]"
              style={{
                left: mounted ? `${markerLeft(item.days_remaining, horizonDays)}%` : `${OVERDUE_PCT}%`,
                backgroundColor: color,
              }}
              title={`${item.label} — ${formatDayMonthYear(item.date)}`}
            />
          );
        })}
      </div>

      <ul className="space-y-1">
        {visible.map((item) => {
          const overdue = item.days_remaining < 0;
          const dueToday = item.days_remaining === 0;
          const soon = item.days_remaining > 0 && item.days_remaining < 7;
          const pillClass = overdue
            ? "bg-critical-bg text-critical"
            : dueToday || soon
              ? "bg-warning-bg text-warning"
              : "bg-secondary text-muted-foreground";
          const pillText = overdue
            ? `${Math.abs(item.days_remaining)}d overdue`
            : dueToday
              ? "Due today"
              : `${item.days_remaining}d left`;
          const rowClass =
            "flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left transition-colors duration-[140ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
          const content = (
            <>
              <div className="w-[116px] shrink-0">
                <div className="text-[12.5px] leading-5 num text-foreground">
                  {formatDayMonthYear(item.date)}
                </div>
                <span
                  className={cn(
                    "mt-0.5 inline-flex items-center rounded px-1.5 py-0.5 text-[11.5px] font-medium leading-4 num",
                    pillClass,
                  )}
                >
                  {pillText}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] leading-5 text-foreground">
                  {item.label}
                </div>
                {item.sublabel ? (
                  <div className="truncate text-[12px] leading-4 text-muted-foreground">
                    {item.sublabel}
                  </div>
                ) : null}
                {item.progress !== null && item.progress !== undefined ? (
                  <ProgressBar value={item.progress} className="mt-1.5" />
                ) : null}
              </div>
            </>
          );
          return (
            <li key={item.id}>
              {onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  className={cn(rowClass, "hover:bg-secondary")}
                >
                  {content}
                </button>
              ) : (
                <div className={rowClass}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <p className="mt-2 px-2 text-[11.5px] text-muted-foreground">
          Showing {visible.length} of {items.length} items
        </p>
      ) : null}
    </div>
  );
}
