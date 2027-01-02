/**
 * Chart colour helpers. The values mirror the CSS custom properties in
 * `app/globals.css` (`--chart-1…7`, semantic success/warning/critical/info)
 * because SVG attributes cannot resolve `var()` — keep both in sync.
 */

export const CHART_PALETTE: readonly string[] = [
  "#2b6cb0", // chart-1 primary blue
  "#6e9fd0", // chart-2 secondary blue
  "#147d79", // chart-3 teal
  "#23966f", // chart-4 green
  "#d99a32", // chart-5 amber
  "#d65355", // chart-6 red
  "#a3b3c6", // chart-7 neutral
];

/** Semantic colours for well-known status keys (donut segments, badges). */
export const STATUS_COLORS: Record<string, string> = {
  completed: "#16805b",
  in_progress: "#2563a6",
  overdue: "#c43d43",
  planned: "#a3b3c6",
  on_hold: "#a66b12",
  cancelled: "#718096",
};

/** Shared non-palette greys used across chart chrome. */
export const CHART_TOKENS = {
  grid: "#e1e7ef",
  axisText: "#718096",
  axisLine: "#e1e7ef",
  track: "#edf2f8",
  surface: "#ffffff",
} as const;

/** Fixed-order palette colour for index `i` (wraps). */
export function paletteColor(index: number): string {
  return CHART_PALETTE[((index % CHART_PALETTE.length) + CHART_PALETTE.length) % CHART_PALETTE.length];
}

/**
 * Resolve a segment colour: explicit override wins, then a semantic colour
 * for known status keys, otherwise the palette in fixed order.
 */
export function segmentColor(key: string, override: string | undefined, index: number): string {
  return override ?? STATUS_COLORS[key] ?? paletteColor(index);
}
