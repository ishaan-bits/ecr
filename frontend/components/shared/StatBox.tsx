import * as React from "react";
import Link from "next/link";
import { cn } from "cn";

export type StatTone = "neutral" | "info" | "success" | "warning" | "critical";

export interface StatItem {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: StatTone;
  /** When set, the whole box links there — counts double as navigation. */
  href?: string;
}

const tile: Record<StatTone, string> = {
  neutral: "bg-[#f7f9fc] border-[#e1e7ef]",
  info: "bg-[#edf4fc] border-[#cfe0f4]",
  success: "bg-[#eaf7f0] border-[#c5e6d6]",
  warning: "bg-[#fff6e5] border-[#f1e0b8]",
  critical: "bg-[#fdeff0] border-[#f4cfd1]",
};

const numberTone: Record<StatTone, string> = {
  neutral: "text-[#17263b]",
  info: "text-[#2563a6]",
  success: "text-[#16805b]",
  warning: "text-[#a66b12]",
  critical: "text-[#c43d43]",
};

const labelTone: Record<StatTone, string> = {
  neutral: "text-[#53657a]",
  info: "text-[#1d4f86]",
  success: "text-[#12684c]",
  warning: "text-[#8a5810]",
  critical: "text-[#a73239]",
};

/**
 * Big colour-coded work boxes for dashboards: one glance = how much is done,
 * pending, overdue. Counts are clickable so they double as navigation.
 */
export function StatBoxes({
  items,
  className,
}: {
  items: StatItem[];
  className?: string;
}) {
  const xl =
    items.length <= 2
      ? "xl:grid-cols-2"
      : items.length <= 4
        ? "xl:grid-cols-4"
        : "xl:grid-cols-6";
  return (
    <div
      className={cn(
        "mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3",
        xl,
        className,
      )}
    >
      {items.map((item) => {
        const tone = item.tone ?? "neutral";
        const body = (
          <>
            <div className={cn("text-[13px] font-medium leading-5", labelTone[tone])}>
              {item.label}
            </div>
            <div
              className={cn(
                "mt-2 text-[30px] font-semibold leading-9 num tracking-[-0.02em]",
                numberTone[tone],
              )}
            >
              {item.value}
            </div>
            {item.hint ? (
              <div className="mt-1 text-[12px] leading-4 text-muted-foreground">
                {item.hint}
              </div>
            ) : null}
          </>
        );
        const base = cn(
          "rounded-lg border px-4 py-3.5 transition-shadow duration-150",
          tile[tone],
        );
        if (item.href) {
          return (
            <Link
              key={item.label}
              href={item.href}
              className={cn(
                base,
                "block hover:shadow-[0_1px_4px_rgba(23,38,59,0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              )}
            >
              {body}
            </Link>
          );
        }
        return (
          <div key={item.label} className={base}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
