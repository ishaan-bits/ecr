"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { ChartEmptyState, ChartSkeleton } from "./ChartSkeleton";
import { ChartLegend, type ChartLegendItem } from "./ChartLegend";
import { ChartTooltip } from "./ChartTooltip";
import { CHART_TOKENS, paletteColor } from "./palette";

export interface TrendPoint {
  /** ISO date, e.g. "2027-01-02". */
  date: string;
  /** Value per series key; null = gap. */
  series: Record<string, number | null>;
}

export interface TrendSeriesDef {
  key: string;
  label: string;
  color: string;
}

export interface TrendChartProps {
  points: TrendPoint[];
  /** Draw order (max ~3 from the frontend controls). Defaults to the keys
   * present in the first point, coloured from the palette. */
  seriesOrder?: TrendSeriesDef[];
  yLabel?: string;
  /** "%" switches the Y domain to 0–100 and suffixes tooltip values. */
  yUnit?: string;
  /** Chart height in px/CSS length; defaults to the `h-[260px]` frame. */
  height?: number | string;
  onPointClick?: (date: string) => void;
  className?: string;
  loading?: boolean;
  emptyText?: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatTickDate(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/**
 * Multi-series trend line (single series renders as a subtle area).
 * X axis shows `d MMM` with ~8 ticks; Y is 0–100 for percentages.
 */
export function TrendChart({
  points,
  seriesOrder,
  yLabel,
  yUnit,
  height,
  onPointClick,
  className,
  loading,
  emptyText,
}: TrendChartProps) {
  const series: TrendSeriesDef[] = React.useMemo(() => {
    if (seriesOrder && seriesOrder.length > 0) return seriesOrder;
    const keys = points.length > 0 ? Object.keys(points[0].series) : [];
    return keys.map((key, index) => ({
      key,
      label: key.replace(/[_-]+/g, " "),
      color: paletteColor(index),
    }));
  }, [seriesOrder, points]);

  const chartData = React.useMemo(
    () =>
      points.map((point) => {
        const row: Record<string, string | number | null> = { date: point.date };
        for (const key of Object.keys(point.series)) {
          row[key] = point.series[key];
        }
        return row;
      }),
    [points],
  );

  if (loading) {
    return <ChartSkeleton height={height ?? 260} className={className} />;
  }

  if (points.length === 0 || series.length === 0) {
    return <ChartEmptyState text={emptyText} height={height ?? 260} className={className} />;
  }

  const percent = yUnit === "%";
  // ~8 ticks regardless of window length (all ticks for short ranges).
  const interval = Math.max(0, Math.ceil(points.length / 8) - 1);
  const single = series.length === 1;

  const legendItems: ChartLegendItem[] = series.map((item) => {
    let latest: number | null = null;
    for (let i = points.length - 1; i >= 0; i -= 1) {
      const value = points[i].series[item.key];
      if (value !== null && value !== undefined) {
        latest = value;
        break;
      }
    }
    return {
      key: item.key,
      label: item.label,
      color: item.color,
      value: latest !== null ? `${latest}${yUnit ?? ""}` : "—",
    };
  });

  const handlePointClick = (activeLabel: string | number | undefined) => {
    if (activeLabel !== undefined && activeLabel !== null && onPointClick) {
      onPointClick(String(activeLabel));
    }
  };

  const tooltip = (
    <Tooltip
      content={({ active, payload, label }) => (
        <ChartTooltip
          active={active}
          payload={payload}
          label={label !== undefined ? formatTickDate(String(label)) : undefined}
          formatter={
            yUnit
              ? (value) =>
                  value === null || value === undefined
                    ? "—"
                    : `${value}${yUnit}`
              : undefined
          }
        />
      )}
    />
  );

  const xAxis = (
    <XAxis
      dataKey="date"
      interval={interval}
      tickFormatter={formatTickDate}
      tick={{ fontSize: 12, fill: CHART_TOKENS.axisText }}
      tickLine={false}
      axisLine={{ stroke: CHART_TOKENS.axisLine }}
    />
  );

  const yAxis = (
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
  );

  return (
    <div className="w-full">
      <div
        className={cn("w-full", height === undefined ? "h-[260px]" : "", className)}
        style={height !== undefined ? { height } : undefined}
      >
        <ResponsiveContainer width="100%" height="100%">
          {single ? (
            <AreaChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              onClick={(state) => {
                if (state.isTooltipActive) handlePointClick(state.activeLabel);
              }}
            >
              <CartesianGrid stroke={CHART_TOKENS.grid} strokeDasharray="3 3" vertical={false} />
              {xAxis}
              {yAxis}
              {tooltip}
              <Area
                dataKey={series[0].key}
                name={series[0].label}
                type="monotone"
                stroke={series[0].color}
                strokeWidth={2}
                fill={series[0].color}
                fillOpacity={0.08}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive
                animationDuration={500}
                animationEasing="ease"
                connectNulls
              />
            </AreaChart>
          ) : (
            <LineChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              onClick={(state) => {
                if (state.isTooltipActive) handlePointClick(state.activeLabel);
              }}
            >
              <CartesianGrid stroke={CHART_TOKENS.grid} strokeDasharray="3 3" vertical={false} />
              {xAxis}
              {yAxis}
              {tooltip}
              {series.map((item) => (
                <Line
                  key={item.key}
                  dataKey={item.key}
                  name={item.label}
                  type="monotone"
                  stroke={item.color}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  isAnimationActive
                  animationDuration={500}
                  animationEasing="ease"
                  connectNulls
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <ChartLegend items={legendItems} className="mt-2.5" aria-label="Series" />
    </div>
  );
}
