import * as React from "react";
import { cn } from "cn";

export interface MetricItem {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "default" | "success" | "warning" | "critical" | "info";
  onClick?: () => void;
}

const toneClasses: Record<NonNullable<MetricItem["tone"]>, string> = {
  default: "text-foreground",
  success: "text-[#18794e]",
  warning: "text-[#996515]",
  critical: "text-[#b42318]",
  info: "text-[#245f93]",
};

/**
 * Unified horizontal summary strip with subtle separators — used instead of
 * floating KPI cards so numbers read like an operational summary.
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
        "grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6",
        className,
      )}
    >
      {items.map((item) => {
        const body = (
          <>
            <div className="text-[12px] font-medium leading-4 text-muted-foreground">
              {item.label}
            </div>
            <div
              className={cn(
                "mt-1.5 text-[26px] font-semibold leading-8 num tracking-[-0.01em]",
                toneClasses[item.tone ?? "default"],
              )}
            >
              {item.value}
            </div>
            {item.hint ? (
              <div className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                {item.hint}
              </div>
            ) : null}
          </>
        );
        if (item.onClick) {
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="px-4 py-3.5 text-left transition-colors hover:bg-[#f8fafc]"
            >
              {body}
            </button>
          );
        }
        return (
          <div key={item.label} className="px-4 py-3.5">
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function ProgressBar({
  value,
  className,
  showLabel = false,
  tone,
}: {
  value: number | null;
  className?: string;
  showLabel?: boolean;
  tone?: "default" | "success" | "warning" | "critical";
}) {
  const safe = value === null || Number.isNaN(value) ? 0 : Math.max(0, Math.min(100, value));
  const barTone =
    tone ??
    (value === null ? "default" : value >= 90 ? "success" : value < 40 ? "warning" : "default");
  const barColor =
    barTone === "success"
      ? "bg-[#18794e]"
      : barTone === "warning"
        ? "bg-[#996515]"
        : barTone === "critical"
          ? "bg-[#b42318]"
          : "bg-[#245f93]";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e7ecf1]"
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
        <span className="w-12 shrink-0 text-right text-[12.5px] num text-muted-foreground">
          {value === null ? "—" : `${value.toFixed(1)}%`}
        </span>
      ) : null}
    </div>
  );
}
