import * as React from "react";
import { cn } from "cn";

/**
 * White operational surface. Deliberately quiet: no header rule, generous
 * padding, so sections read through spacing rather than nested boxes.
 */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  flush = false,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(20,32,46,0.05)]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex min-h-12 items-center justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold leading-6 text-foreground">
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          ) : null}
        </header>
      )}
      <div className={cn(flush ? "" : "px-5 pb-5 pt-3", bodyClassName)}>{children}</div>
    </section>
  );
}
