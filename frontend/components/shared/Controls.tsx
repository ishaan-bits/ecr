import * as React from "react";
import { Search } from "lucide-react";
import { cn } from "cn";
import type { Option } from "@/lib/api/types";

export function Field({
  label,
  children,
  htmlFor,
  className,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
  hint?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label
        htmlFor={htmlFor}
        className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="text-[11.5px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const controlClass =
  "h-8 w-full rounded-[3px] border border-input bg-white px-2.5 text-[13px] text-foreground " +
  "placeholder:text-[#9aa6b2] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40 " +
  "disabled:cursor-not-allowed disabled:bg-[#f2f4f6] disabled:text-muted-foreground";

export function SelectControl({
  value,
  onChange,
  options,
  placeholder,
  className,
  id,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
  id?: string;
  "aria-label"?: string;
}) {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      className={cn(controlClass, "cursor-pointer pr-7", className)}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function TextInput({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  className,
  onEnter,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  onEnter?: () => void;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a97a4]"
        aria-hidden
      />
      <input
        type="search"
        className={cn(controlClass, "pl-8")}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onEnter?.();
        }}
      />
    </div>
  );
}

/** Compact toolbar row used above operational tables. */
export function Toolbar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-3 flex flex-wrap items-end gap-2 rounded-[4px] border border-border bg-card px-3 py-2.5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center",
        className,
      )}
    >
      <p className="text-[13.5px] font-medium text-foreground">{title}</p>
      {description ? (
        <p className="max-w-md text-[12.5px] text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function LoadingRows({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex} className="border-b border-[#eef1f4]">
          {Array.from({ length: columns }).map((__, colIndex) => (
            <td key={colIndex} className="px-3 py-2.5">
              <div
                className="h-3 animate-pulse rounded-[2px] bg-[#eef1f4]"
                style={{ width: colIndex === 0 ? "60%" : `${40 + ((rowIndex + colIndex) % 4) * 12}%` }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
