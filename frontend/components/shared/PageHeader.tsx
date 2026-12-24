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
    <div className={cn("mb-4", className)}>
      {breadcrumbs ? <div className="mb-1.5 sm:hidden">{breadcrumbs}</div> : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[19px] font-semibold leading-7 text-foreground">{title}</h1>
          {subtitle ? (
            <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground">
      {items.map((item, index) => (
        <React.Fragment key={`${item.label}-${index}`}>
          {index > 0 ? <span aria-hidden className="text-[#aab4be]">/</span> : null}
          {item.href ? (
            <a
              href={item.href}
              className="hover:text-primary hover:underline underline-offset-2"
            >
              {item.label}
            </a>
          ) : (
            <span className="text-foreground/80">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
