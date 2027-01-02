"use client";

import * as React from "react";
import { cn } from "cn";

/**
 * Standard chart container: white card with a header row (title, optional
 * subtitle, optional actions slot) and a body sized to `height`.
 */
export interface ChartPanelProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Right-aligned controls: view-mode toggle, sort select, etc. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Minimum body height (px or CSS length). Default 260. */
  height?: number | string;
  bodyClassName?: string;
}

export function ChartPanel({
  title,
  subtitle,
  actions,
  children,
  className,
  height = 260,
  bodyClassName,
}: ChartPanelProps) {
  return (
    <section
      className={cn(
        "flex flex-col rounded-lg border border-border bg-card",
        className,
      )}
    >
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-4">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold leading-6 text-foreground">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-[12.5px] leading-[18px] text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        ) : null}
      </header>
      <div
        className={cn("min-w-0 flex-1 px-5 pb-5 pt-3", bodyClassName)}
        style={{ minHeight: height }}
      >
        {children}
      </div>
    </section>
  );
}
