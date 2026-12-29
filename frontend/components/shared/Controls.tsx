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
  required,
}: {
  label: string;
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
  hint?: string;
  required?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="text-[13px] font-medium leading-5 text-[#495869]"
      >
        {label}
        {required ? (
          <span className="ml-0.5 text-[#b42318]" aria-hidden>
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint ? <p className="text-[12.5px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const controlClass =
  "h-10 w-full rounded-md border border-border-strong bg-white px-3 text-[13.5px] text-foreground " +
  "placeholder:text-[#8a97a4] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 " +
  "disabled:cursor-not-allowed disabled:bg-[#f4f6f8] disabled:text-muted-foreground";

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
      className={cn(controlClass, "cursor-pointer pr-8", className)}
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
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#68778a]"
        aria-hidden
      />
      <input
        type="search"
        className={cn(controlClass, "pl-9")}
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

/** Compact toolbar row used above operational tables — borderless so filters
 * sit quietly on the page instead of inside another box. */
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
        "mb-5 flex flex-wrap items-center gap-2.5",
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
        "flex flex-col items-center justify-center gap-2 px-6 py-14 text-center",
        className,
      )}
    >
      <p className="text-[14px] font-medium text-foreground">{title}</p>
      {description ? (
        <p className="max-w-md text-[13px] leading-5 text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function LoadingRows({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex} className="border-b border-[#eef1f4]">
          {Array.from({ length: columns }).map((__, colIndex) => (
            <td key={colIndex} className="px-3 py-3">
              <div
                className="h-3 animate-pulse rounded bg-[#eef1f4]"
                style={{ width: colIndex === 0 ? "60%" : `${40 + ((rowIndex + colIndex) % 4) * 12}%` }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
