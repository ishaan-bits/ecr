import * as React from "react";
import { cn } from "cn";

export interface MetricItem {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "default" | "success" | "warning" | "critical" | "info";
}

const toneClasses: Record<NonNullable<MetricItem["tone"]>, string> = {
  default: "text-foreground",
  success: "text-[#237a57]",
  warning: "text-[#a66a15]",
  critical: "text-[#b42318]",
  info: "text-[#245b89]",
};

/**
 * Compact horizontal metric strip. Used instead of oversized dashboard cards
 * so that numbers read like an operational summary rather than marketing tiles.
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
        "grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-[4px] border border-border bg-card sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7",
        className,
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
            {item.label}
          </div>
          <div
            className={cn(
              "mt-1 text-[21px] font-semibold leading-6 num",
              toneClasses[item.tone ?? "default"],
            )}
          >
            {item.value}
          </div>
          {item.hint ? (
            <div className="mt-0.5 text-[11.5px] text-muted-foreground">{item.hint}</div>
          ) : null}
        </div>
      ))}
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
      ? "bg-[#237a57]"
      : barTone === "warning"
        ? "bg-[#a66a15]"
        : barTone === "critical"
          ? "bg-[#b42318]"
          : "bg-[#245b89]";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e6eaee]"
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
        <span className="w-12 shrink-0 text-right text-[12px] num text-muted-foreground">
          {value === null ? "—" : `${value.toFixed(1)}%`}
        </span>
      ) : null}
    </div>
  );
}
