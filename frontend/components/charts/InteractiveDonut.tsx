"use client";

import * as React from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { cn } from "cn";
import { ChartEmptyState, ChartSkeleton } from "./ChartSkeleton";
import { ChartLegend, type ChartLegendItem } from "./ChartLegend";
import { ChartTooltip } from "./ChartTooltip";
import { CHART_TOKENS, segmentColor } from "./palette";

export interface DonutSegment {
  key: string;
  label: string;
  count: number;
  /** Explicit colour override; otherwise status colours / palette order. */
  color?: string;
}

export interface InteractiveDonutProps {
  data: DonutSegment[];
  /** Defaults to the sum of segment counts. */
  total?: number;
  /** Small caption under the centre figure, e.g. "projects". */
  centerLabel?: string;
  onSegmentClick?: (key: string) => void;
  /** Keeps a segment emphasised (others dim) when nothing is hovered. */
  selectedKey?: string;
  /** Chart height in px/CSS length; defaults to the `h-[260px]` frame. */
  height?: number | string;
  className?: string;
  loading?: boolean;
  emptyText?: string;
}

function formatCount(value: number): string {
  return value.toLocaleString("en-IN");
}

/**
 * Donut with a total in the centre and a clickable legend below. The legend
 * doubles as the keyboard path (focusable buttons); the chart itself is
 * `role="img"` with a summarising aria-label.
 */
export function InteractiveDonut({
  data,
  total,
  centerLabel,
  onSegmentClick,
  selectedKey,
  height,
  className,
  loading,
  emptyText,
}: InteractiveDonutProps) {
  const [hoverKey, setHoverKey] = React.useState<string | null>(null);

  if (loading) {
    return <ChartSkeleton height={height ?? 260} rows={3} className={className} />;
  }

  if (data.length === 0) {
    return (
      <ChartEmptyState
        text={emptyText}
        height={height ?? 260}
        className={className}
      />
    );
  }

  const segments = data.map((segment, index) => ({
    ...segment,
    fill: segmentColor(segment.key, segment.color, index),
  }));
  const sum = segments.reduce((acc, segment) => acc + segment.count, 0);
  const totalValue = total ?? sum;
  const dimKey = hoverKey ?? selectedKey ?? null;

  const legendItems: ChartLegendItem[] = segments.map((segment) => ({
    key: segment.key,
    label: segment.label,
    color: segment.fill,
    value: formatCount(segment.count),
    percent: totalValue > 0 ? Number(((segment.count / totalValue) * 100).toFixed(1)) : 0,
  }));

  const summary = `${formatCount(totalValue)} total. ${segments
    .map((segment) => `${segment.label} ${formatCount(segment.count)}`)
    .join(", ")}.`;

  return (
    <div className="w-full">
      <div
        className={cn(
          "relative w-full",
          height === undefined ? "h-[260px]" : "",
          className,
        )}
        style={height !== undefined ? { height } : undefined}
        role="img"
        aria-label={summary}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={segments}
              dataKey="count"
              nameKey="label"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={1}
              stroke={CHART_TOKENS.surface}
              strokeWidth={2}
              isAnimationActive
              animationDuration={400}
              animationEasing="ease"
              onMouseEnter={(entry) => {
                const key = (entry.payload as DonutSegment | undefined)?.key;
                if (key) setHoverKey(key);
              }}
              onMouseLeave={() => setHoverKey(null)}
              onClick={(entry) => {
                const key = (entry.payload as DonutSegment | undefined)?.key;
                if (key) onSegmentClick?.(key);
              }}
            >
              {segments.map((segment) => (
                <Cell
                  key={segment.key}
                  fill={segment.fill}
                  opacity={dimKey && dimKey !== segment.key ? 0.35 : 1}
                  style={{ cursor: onSegmentClick ? "pointer" : undefined }}
                />
              ))}
            </Pie>
            <Tooltip
              cursor={false}
              content={({ active, payload, label }) => {
                const entry = payload?.[0]?.payload as
                  | (DonutSegment & { fill?: string })
                  | undefined;
                if (!entry) return null;
                const color = entry.fill ?? entry.color;
                const share =
                  totalValue > 0
                    ? `${((entry.count / totalValue) * 100).toFixed(1)}%`
                    : "0%";
                return (
                  <ChartTooltip
                    active={active}
                    label={entry.label ?? label}
                    payload={[
                      { name: "Count", value: entry.count, color },
                      { name: "Share", value: share, color },
                    ]}
                  />
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-semibold leading-8 num tracking-[-0.01em] text-foreground">
            {formatCount(totalValue)}
          </span>
          {centerLabel ? (
            <span className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
              {centerLabel}
            </span>
          ) : null}
        </div>
      </div>
      <ChartLegend
        items={legendItems}
        onClick={onSegmentClick ? (item) => item.key && onSegmentClick(item.key) : undefined}
        className="mt-3"
        aria-label="Segments"
      />
    </div>
  );
}
