"use client";

import * as React from "react";
import { ReportsModule } from "@/components/reports/ReportsModule";

export default function ReviewQueuePage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded-lg bg-[#eef1f4]" />
          <div className="h-64 animate-pulse rounded-lg bg-[#eef1f4]" />
        </div>
      }
    >
      <ReportsModule initialTab="pending" />
    </React.Suspense>
  );
}
