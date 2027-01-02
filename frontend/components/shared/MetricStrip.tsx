import * as React from "react";
import Link from "next/link";
import { cn } from "cn";

export interface MetricItem {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "default" | "success" | "warning" | "critical" | "info";
  onClick?: () => void;
  /** When set, the whole cell links there — counts double as navigation. */
  href?: string;
}

const toneClasses: Record<NonNullable<MetricItem["tone"]>, string> = {
  default: "text-foreground",
  success: "text-[#16805b]",
  warning: "text-[#a66b12]",
  critical: "text-[#c43d43]",
  info: "text-[#2563a6]",
};

/**
 * One quiet summary surface with hairline separators — numbers read like an
 * operational summary, not marketing tiles.
 */
export function MetricStrip({
  items,
  className,
}: {
  items: MetricItem[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-lg bg-card sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6",
        className,
      )}
    >
      {items.map((item) => {
        const body = (
          <>
            <div className="text-[13px] leading-5 text-muted-foreground">
              {item.label}
            </div>
            <div
              className={cn(
                "mt-1 text-[30px] font-semibold leading-9 num tracking-[-0.015em]",
                toneClasses[item.tone ?? "default"],
              )}
            >
              {item.value}
            </div>
            {item.hint ? (
              <div className="mt-0.5 text-[12.5px] leading-4 text-muted-foreground">
                {item.hint}
              </div>
            ) : null}
          </>
        );
        if (item.href) {
          return (
            <Link
              key={item.label}
              href={item.href}
              className="block px-5 py-4 text-left transition-colors duration-150 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {body}
            </Link>
          );
        }
        if (item.onClick) {
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="px-5 py-4 text-left transition-colors duration-150 hover:bg-secondary"
            >
              {body}
            </button>
          );
        }
        return (
          <div key={item.label} className="px-5 py-4">
            {body}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Progress indicator with restrained colour coding:
 * grey = nothing reported · blue = under way · green = complete ·
 * amber = on hold · red = overdue. The numeric label matches the bar tone.
 */
export function ProgressBar({
  value,
  className,
  showLabel = false,
  tone,
  overdue,
  onHold,
}: {
  value: number | null;
  className?: string;
  showLabel?: boolean;
  tone?: "default" | "muted" | "success" | "warning" | "critical";
  overdue?: boolean;
  onHold?: boolean;
}) {
  const safe = value === null || Number.isNaN(value) ? 0 : Math.max(0, Math.min(100, value));
  const barTone =
    tone ??
    (value === null || value === 0
      ? "muted"
      : overdue
        ? "critical"
        : onHold
          ? "warning"
          : value >= 100
            ? "success"
            : "default");
  const barColor =
    barTone === "success"
      ? "bg-[#16805b]"
      : barTone === "warning"
        ? "bg-[#a66b12]"
        : barTone === "critical"
          ? "bg-[#c43d43]"
          : barTone === "muted"
            ? "bg-[#a3b3c6]"
            : "bg-[#2563a6]";
  const labelColor =
    barTone === "success"
      ? "text-[#16805b]"
      : barTone === "warning"
        ? "text-[#a66b12]"
        : barTone === "critical"
          ? "text-[#c43d43]"
          : barTone === "muted"
            ? "text-muted-foreground"
            : "text-[#2563a6]";
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e1e7ef]"
        role="progressbar"
        aria-valuenow={safe}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-300", barColor)}
          style={{ width: `${safe}%` }}
        />
      </div>
      {showLabel ? (
        <span
          className={cn(
            "w-12 shrink-0 text-right text-[13px] font-medium num",
            labelColor,
          )}
        >
          {value === null ? "—" : `${value.toFixed(1)}%`}
        </span>
      ) : null}
    </div>
  );
}
