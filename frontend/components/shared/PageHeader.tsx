import * as React from "react";
import { cn } from "cn";

export function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumbs,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumbs?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5", className)}>
      {breadcrumbs ? <div className="mb-2 sm:hidden">{breadcrumbs}</div> : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-8 tracking-[-0.01em] text-foreground">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-1 max-w-3xl text-[13px] leading-5 text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex flex-wrap items-center gap-1 text-[12.5px] text-muted-foreground"
    >
      {items.map((item, index) => (
        <React.Fragment key={`${item.label}-${index}`}>
          {index > 0 ? (
            <span aria-hidden className="text-[#a3b3c6]">
              /
            </span>
          ) : null}
          {item.href ? (
            <a href={item.href} className="hover:text-primary hover:underline underline-offset-2">
              {item.label}
            </a>
          ) : (
            <span className="text-foreground/90">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
