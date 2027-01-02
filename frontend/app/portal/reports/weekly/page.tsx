"use client";
import * as React from "react";
import { WeeklyReport } from "@/components/reports/WeeklyReport";

export default function WeeklyReportsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded-lg bg-[#eef1f4]" />
          <div className="h-64 animate-pulse rounded-lg bg-[#eef1f4]" />
        </div>
      }
    >
      <WeeklyReport />
    </React.Suspense>
  );
}
