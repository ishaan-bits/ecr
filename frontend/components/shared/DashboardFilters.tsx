"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, X } from "lucide-react";
import { cn } from "cn";
import { SelectControl, TextInput } from "@/components/shared/Controls";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Option } from "@/lib/api/types";

/**
 * URL-driven dashboard filter row.
 *
 * All state lives in the query string (`range`, `from`, `to`, `division`,
 * `project`, `category`, `status`) so back/forward, refresh and shared links
 * all keep working (spec §17). Pages that depend on each other (e.g. project
 * options following the selected division) re-derive their option lists from
 * `onStateChange` / the URL themselves — this component only emits changes.
 */

export type RangeKey =
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "last90"
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "fy"
  | "custom";

export const DEFAULT_RANGE: RangeKey = "last30";

export const RANGE_OPTIONS: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "last90", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "fy", label: "Financial year (Apr–Mar)" },
  { value: "custom", label: "Custom" },
];

export interface DashboardFilterParams {
  range: string;
  from: string;
  to: string;
  division: string;
  project: string;
  category: string;
  status: string;
}

export interface DashboardFilterState {
  range: RangeKey;
  /** Resolved concrete window (local dates, ISO yyyy-mm-dd). */
  from: string;
  to: string;
  /** Raw URL values — empty string when the param is absent. */
  params: DashboardFilterParams;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toISO(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/**
 * Resolve a range key to concrete local dates. `custom` uses the supplied
 * `from`/`to` (a missing bound collapses to the other; both missing falls
 * back to the default 30-day window). Financial year runs 1 Apr → 31 Mar.
 */
export function resolveRange(
  range: string | null | undefined,
  from?: string | null,
  to?: string | null,
): { from: string; to: string } {
  const today = startOfDay(new Date());
  const shift = (days: number): string => {
    const date = new Date(today);
    date.setDate(date.getDate() + days);
    return toISO(date);
  };
  const key = range || DEFAULT_RANGE;

  switch (key) {
    case "today":
      return { from: toISO(today), to: toISO(today) };
    case "yesterday":
      return { from: shift(-1), to: shift(-1) };
    case "last7":
      return { from: shift(-6), to: toISO(today) };
    case "last30":
      return { from: shift(-29), to: toISO(today) };
    case "last90":
      return { from: shift(-89), to: toISO(today) };
    case "this_month":
      return {
        from: toISO(new Date(today.getFullYear(), today.getMonth(), 1)),
        to: toISO(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
      };
    case "last_month":
      return {
        from: toISO(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
        to: toISO(new Date(today.getFullYear(), today.getMonth(), 0)),
      };
    case "this_quarter": {
      const quarterStart = Math.floor(today.getMonth() / 3) * 3;
      return {
        from: toISO(new Date(today.getFullYear(), quarterStart, 1)),
        to: toISO(new Date(today.getFullYear(), quarterStart + 3, 0)),
      };
    }
    case "fy": {
      // 1 Apr of the FY containing today → 31 Mar the following year.
      const startYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
      return {
        from: toISO(new Date(startYear, 3, 1)),
        to: toISO(new Date(startYear + 1, 2, 31)),
      };
    }
    case "custom": {
      if (from && to) return { from, to };
      if (from) return { from, to: from };
      if (to) return { from: to, to };
      return { from: shift(-29), to: toISO(today) };
    }
    default:
      return { from: shift(-29), to: toISO(today) };
  }
}

function formatDate(iso: string, withYear: boolean): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** Human label for the active period, e.g. "1 Dec – 30 Dec 2026" or "FY 2026–27". */
export function formatRangeLabel(state: {
  range: string;
  from: string;
  to: string;
}): string {
  if (state.range === "fy" && state.from && state.to) {
    const startYear = state.from.slice(0, 4);
    const endYear = state.to.slice(0, 4);
    return `FY ${startYear}–${endYear.slice(2)}`;
  }
  if (!state.from || !state.to) return "—";
  if (state.from === state.to) return formatDate(state.from, true);
  const sameYear = state.from.slice(0, 4) === state.to.slice(0, 4);
  return `${formatDate(state.from, !sameYear)} – ${formatDate(state.to, true)}`;
}

function buildState(params: URLSearchParams): DashboardFilterState {
  const range = (params.get("range") || DEFAULT_RANGE) as RangeKey;
  const rawFrom = params.get("from");
  const rawTo = params.get("to");
  const resolved = resolveRange(range, rawFrom, rawTo);
  return {
    range,
    from: resolved.from,
    to: resolved.to,
    params: {
      range: params.get("range") ?? "",
      from: rawFrom ?? "",
      to: rawTo ?? "",
      division: params.get("division") ?? "",
      project: params.get("project") ?? "",
      category: params.get("category") ?? "",
      status: params.get("status") ?? "",
    },
  };
}

export interface DashboardFiltersProps {
  showProject?: boolean;
  showCategory?: boolean;
  showStatus?: boolean;
  showDivision?: boolean;
  showRange?: boolean;
  divisionOptions?: Option[];
  projectOptions?: Option[];
  categoryOptions?: Option[];
  statusOptions?: Option[];
  /** Renders an export control (link or callback). */
  exportHref?: string;
  onExport?: () => void;
  /** Fires on mount and whenever the URL filter state changes. */
  onStateChange?: (state: DashboardFilterState) => void;
  className?: string;
}

const CHIP_KEYS = ["division", "project", "category", "status"] as const;
type ChipKey = (typeof CHIP_KEYS)[number];

const CHIP_LABELS: Record<ChipKey, string> = {
  division: "Division",
  project: "Project",
  category: "Category",
  status: "Status",
};

export function DashboardFilters({
  showProject = true,
  showCategory = true,
  showStatus = true,
  showDivision = true,
  showRange = true,
  divisionOptions,
  projectOptions,
  categoryOptions,
  statusOptions,
  exportHref,
  onExport,
  onStateChange,
  className,
}: DashboardFiltersProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const state = React.useMemo(() => buildState(searchParams), [searchParams]);

  // Kept in a ref so an inline callback cannot cause an update loop.
  const onStateChangeRef = React.useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  React.useEffect(() => {
    onStateChangeRef.current?.(state);
  }, [state]);

  const applyPatch = React.useCallback(
    (patch: Partial<Record<keyof DashboardFilterParams, string | null>>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [searchParams, router, pathname],
  );

  const setRange = (value: string) => {
    if (value === "custom") {
      // Prefill the custom inputs with the window currently on screen.
      applyPatch({ range: "custom", from: state.from, to: state.to });
      return;
    }
    applyPatch({ range: value, from: null, to: null });
  };

  const anyActive = Object.values(state.params).some(Boolean);

  const optionsFor = (
    options: Option[] | undefined,
    placeholder: string,
  ): Option[] => [{ value: "", label: placeholder }, ...(options ?? [])];

  // A dimension select renders only when its page enables it AND supplies
  // options — an empty select would be a dead control (options arrive from
  // useDivisions / useOptions on the page).
  const showSelect = (
    visible: boolean,
    options: Option[] | undefined,
  ): boolean => visible && Boolean(options && options.length > 0);

  const chipOptions = (key: ChipKey): Option[] | undefined =>
    key === "division"
      ? divisionOptions
      : key === "project"
        ? projectOptions
        : key === "category"
          ? categoryOptions
          : statusOptions;

  return (
    <div className={cn("mb-5 flex flex-wrap items-center gap-2.5", className)}>
      {showRange ? (
        <SelectControl
          value={state.params.range || DEFAULT_RANGE}
          onChange={setRange}
          options={RANGE_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          className="w-[188px] cursor-pointer"
          aria-label="Date range"
        />
      ) : null}

      {state.params.range === "custom" || state.params.from || state.params.to ? (
        <>
          <TextInput
            type="date"
            value={state.params.from}
            onChange={(event) => applyPatch({ from: event.target.value || null, range: "custom" })}
            className="w-[154px]"
            aria-label="From date"
          />
          <TextInput
            type="date"
            value={state.params.to}
            onChange={(event) => applyPatch({ to: event.target.value || null, range: "custom" })}
            className="w-[154px]"
            aria-label="To date"
          />
        </>
      ) : null}

      {showSelect(showDivision, divisionOptions) ? (
        <SelectControl
          value={state.params.division}
          onChange={(value) => applyPatch({ division: value || null })}
          options={optionsFor(divisionOptions, "All divisions")}
          className="w-48"
          aria-label="Filter by division"
        />
      ) : null}

      {showSelect(showProject, projectOptions) ? (
        <SelectControl
          value={state.params.project}
          onChange={(value) => applyPatch({ project: value || null })}
          options={optionsFor(projectOptions, "All projects")}
          className="w-52"
          aria-label="Filter by project"
        />
      ) : null}

      {showSelect(showCategory, categoryOptions) ? (
        <SelectControl
          value={state.params.category}
          onChange={(value) => applyPatch({ category: value || null })}
          options={optionsFor(categoryOptions, "All categories")}
          className="w-48"
          aria-label="Filter by category"
        />
      ) : null}

      {showSelect(showStatus, statusOptions) ? (
        <SelectControl
          value={state.params.status}
          onChange={(value) => applyPatch({ status: value || null })}
          options={optionsFor(statusOptions, "All statuses")}
          className="w-44"
          aria-label="Filter by status"
        />
      ) : null}

      {/* Removable chips for the active dimension filters */}
      {CHIP_KEYS.map((key) => {
        const value = state.params[key];
        if (!value) return null;
        const label = chipOptions(key)?.find((option) => option.value === value)?.label ?? value;
        return (
          <span
            key={key}
            className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[12.5px] leading-4 text-foreground"
          >
            <span className="truncate">
              {CHIP_LABELS[key]}: {label}
            </span>
            <button
              type="button"
              aria-label={`Clear ${CHIP_LABELS[key].toLowerCase()} filter`}
              onClick={() => applyPatch({ [key]: null })}
              className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors duration-[140ms] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        );
      })}

      {anyActive ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            applyPatch({
              range: null,
              from: null,
              to: null,
              division: null,
              project: null,
              category: null,
              status: null,
            })
          }
        >
          Reset
        </Button>
      ) : null}

      {exportHref ? (
        <a
          href={exportHref}
          download
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label="Export data"
        >
          <Download className="size-3.5" aria-hidden />
          Export
        </a>
      ) : onExport ? (
        <Button variant="outline" size="sm" onClick={onExport} aria-label="Export data">
          <Download className="size-3.5" aria-hidden />
          Export
        </Button>
      ) : null}
    </div>
  );
}
