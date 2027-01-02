"use client";

import * as React from "react";
import { cn } from "cn";

export interface ChartLegendItem {
  /** Stable identity for click/selection handling. */
  key?: string;
  label: string;
  color: string;
  /** Display value for this series (count, total, latest point…). */
  value?: React.ReactNode;
  /** Optional share, e.g. `42.5` rendered as `42.5%`. */
  percent?: number | string;
}

export interface ChartLegendProps {
  items: ChartLegendItem[];
  /** When provided, items render as focusable buttons. */
  onClick?: (item: ChartLegendItem, index: number) => void;
  /** Render an accessible <table> alternative instead of the inline legend. */
  asTable?: boolean;
  className?: string;
  "aria-label"?: string;
}

function displayPercent(percent: ChartLegendItem["percent"]): string | null {
  if (percent === undefined || percent === null) return null;
  return typeof percent === "number" ? `${percent}%` : percent;
}

/**
 * Horizontal wrapping legend (colour dot + label + value/percent).
 * With `asTable` it doubles as the accessible tabular alternative for a
 * chart that is otherwise visual-only.
 */
export function ChartLegend({
  items,
  onClick,
  asTable = false,
  className,
  "aria-label": ariaLabel = "Chart legend",
}: ChartLegendProps) {
  if (items.length === 0) return null;

  if (asTable) {
    const showPercent = items.some((item) => item.percent !== undefined);
    return (
      <div className={cn("w-full overflow-x-auto", className)}>
        <table className="w-full text-[13px]" aria-label={ariaLabel}>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-1.5 pr-4 text-left font-medium text-muted-foreground">
                Series
              </th>
              <th scope="col" className="py-1.5 pr-4 text-right font-medium text-muted-foreground">
                Value
              </th>
              {showPercent ? (
                <th scope="col" className="py-1.5 text-right font-medium text-muted-foreground">
                  Share
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.key ?? item.label} className="border-b border-border/60 last:border-0">
                <td className="py-1.5 pr-4">
                  <span className="flex items-center gap-2 text-foreground">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden
                    />
                    {item.label}
                  </span>
                </td>
                <td className="py-1.5 pr-4 text-right num text-foreground">
                  {item.value ?? "—"}
                </td>
                {showPercent ? (
                  <td className="py-1.5 text-right num text-muted-foreground">
                    {displayPercent(item.percent) ?? "—"}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <ul
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5", className)}
      aria-label={ariaLabel}
    >
      {items.map((item, index) => {
        const content = (
          <>
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
              aria-hidden
            />
            <span className="truncate">{item.label}</span>
            {item.value !== undefined ? (
              <span className="font-medium num text-foreground">{item.value}</span>
            ) : null}
            {displayPercent(item.percent) !== null ? (
              <span className="num text-muted-foreground">
                ({displayPercent(item.percent)})
              </span>
            ) : null}
          </>
        );
        const base =
          "inline-flex max-w-full items-center gap-1.5 text-[12.5px] leading-5 text-muted-foreground";
        return (
          <li key={item.key ?? item.label} className="min-w-0">
            {onClick ? (
              <button
                type="button"
                onClick={() => onClick(item, index)}
                className={cn(
                  base,
                  "rounded-sm px-0.5 transition-colors duration-[140ms] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                )}
              >
                {content}
              </button>
            ) : (
              <span className={base}>{content}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
