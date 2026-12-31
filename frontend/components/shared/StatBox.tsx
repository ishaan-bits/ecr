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
  neutral: "bg-[#f7f9fc] border-[#e7ecf1]",
  info: "bg-[#eff6fc] border-[#cfdff0]",
  success: "bg-[#edf8f1] border-[#c9e7d5]",
  warning: "bg-[#fff7e6] border-[#f0e0b8]",
  critical: "bg-[#fef1f0] border-[#f4cdc9]",
};

const numberTone: Record<StatTone, string> = {
  neutral: "text-[#14202e]",
  info: "text-[#245f93]",
  success: "text-[#18794e]",
  warning: "text-[#996515]",
  critical: "text-[#b42318]",
};

const labelTone: Record<StatTone, string> = {
  neutral: "text-[#495869]",
  info: "text-[#3d6a91]",
  success: "text-[#2d6a4f]",
  warning: "text-[#8a5f1c]",
  critical: "text-[#9c3129]",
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
                "mt-2 text-[36px] font-semibold leading-[40px] num tracking-[-0.02em]",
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
          "rounded-xl border px-4 py-3.5 transition-shadow duration-150",
          tile[tone],
        );
        if (item.href) {
          return (
            <Link
              key={item.label}
              href={item.href}
              className={cn(
                base,
                "block hover:shadow-[0_1px_4px_rgba(20,32,46,0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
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
