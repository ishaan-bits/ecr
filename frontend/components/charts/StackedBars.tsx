"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { ChartEmptyState, ChartSkeleton } from "./ChartSkeleton";
import { ChartLegend, type ChartLegendItem } from "./ChartLegend";
import { ChartTooltip } from "./ChartTooltip";
import { CHART_TOKENS } from "./palette";

export interface StackedSegmentDef {
  key: string;
  label: string;
  color: string;
}

export interface StackedBarRow {
  key: string;
  label: string;
  /** Raw counts per segment key. */
  segments: Record<string, number>;
}

export interface StackedBarsProps {
  data: StackedBarRow[];
  /** Draw order — last entry stacks on top. */
  segmentOrder: StackedSegmentDef[];
  /** `percent` normalises every row to 100%. */
  mode?: "count" | "percent";
  onSegmentClick?: (rowKey: string, segmentKey: string) => void;
  /** Axis caption, e.g. "Reports". */
  yLabel?: string;
  /** Chart height in px/CSS length; defaults to the `h-[260px]` frame. */
  height?: number | string;
  className?: string;
  loading?: boolean;
  emptyText?: string;
}

type ChartRow = { key: string; label: string } & Record<string, string | number | undefined>;

/**
 * Vertical stacked columns — one column per row (e.g. a division), segments
 * stacked. Segment keys become the data keys, so avoid using `key`/`label`
 * as segment names.
 */
export function StackedBars({
  data,
  segmentOrder,
  mode = "count",
  onSegmentClick,
  yLabel,
  height,
  className,
  loading,
  emptyText,
}: StackedBarsProps) {
  const percent = mode === "percent";

  const chartData: ChartRow[] = React.useMemo(
    () =>
      data.map((row) => {
        const total = segmentOrder.reduce(
          (acc, segment) => acc + (row.segments[segment.key] ?? 0),
          0,
        );
        const flat: ChartRow = { key: row.key, label: row.label };
        for (const segment of segmentOrder) {
          const value = row.segments[segment.key] ?? 0;
          flat[segment.key] = percent
            ? total > 0
              ? Number(((value / total) * 100).toFixed(2))
              : 0
            : value;
        }
        return flat;
      }),
    [data, segmentOrder, percent],
  );

  if (loading) {
    return <ChartSkeleton height={height ?? 260} rows={4} className={className} />;
  }

  if (data.length === 0 || segmentOrder.length === 0) {
    return <ChartEmptyState text={emptyText} height={height ?? 260} className={className} />;
  }

  const totals = new Map<string, number>();
  for (const row of data) {
    for (const segment of segmentOrder) {
      totals.set(
        segment.key,
        (totals.get(segment.key) ?? 0) + (row.segments[segment.key] ?? 0),
      );
    }
  }

  const legendItems: ChartLegendItem[] = segmentOrder.map((segment) => ({
    key: segment.key,
    label: segment.label,
    color: segment.color,
    value: percent ? undefined : (totals.get(segment.key) ?? 0),
  }));

  return (
    <div className="w-full">
      <div
        className={cn("w-full", height === undefined ? "h-[260px]" : "", className)}
        style={height !== undefined ? { height } : undefined}
      >
        <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART_TOKENS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            interval={0}
            tick={{ fontSize: 12, fill: CHART_TOKENS.axisText }}
            tickLine={false}
            axisLine={{ stroke: CHART_TOKENS.axisLine }}
          />
          <YAxis
            domain={percent ? [0, 100] : [0, "auto"]}
            width={44}
            tick={{ fontSize: 12, fill: CHART_TOKENS.axisText }}
            tickLine={false}
            axisLine={false}
            label={
              yLabel
                ? {
                    value: yLabel,
                    angle: -90,
                    position: "insideLeft",
                    offset: 10,
                    style: { fill: CHART_TOKENS.axisText, fontSize: 11 },
                  }
                : undefined
            }
          />
          <Tooltip
            cursor={{ fill: "rgba(225, 231, 239, 0.45)" }}
            content={({ active, payload, label }) => (
              <ChartTooltip
                active={active}
                payload={payload}
                label={label}
                formatter={
                  percent
                    ? (value) =>
                        `${typeof value === "number" ? value.toFixed(1) : value}%`
                    : undefined
                }
              />
            )}
          />
          {segmentOrder.map((segment) => (
            <Bar
              key={segment.key}
              dataKey={segment.key}
              name={segment.label}
              stackId="stack"
              fill={segment.color}
              maxBarSize={56}
              onClick={(entry) => {
                const rowKey = (entry.payload as ChartRow | undefined)?.key;
                if (rowKey !== undefined && rowKey !== null) {
                  onSegmentClick?.(rowKey, segment.key);
                }
              }}
            />
          ))}
        </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend items={legendItems} className="mt-2.5" aria-label="Segments" />
    </div>
  );
}
