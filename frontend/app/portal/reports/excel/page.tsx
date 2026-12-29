"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { UploadStep } from "@/components/excel/UploadStep";
import { ReviewStep } from "@/components/excel/ReviewStep";

export default function ExcelImportPage() {
  return (
    <React.Suspense>
      <ExcelImportFlow />
    </React.Suspense>
  );
}

function ExcelImportFlow() {
  const router = useRouter();
  const filters = useSearchParams();
  const rawBatch = filters.get("batch");
  const batchId = rawBatch ? Number(rawBatch) : null;
  const validBatchId = batchId !== null && Number.isFinite(batchId) && batchId > 0 ? batchId : null;

  function openBatch(id: number) {
    router.replace(`/portal/reports/excel?batch=${id}`);
  }

  function backToUpload() {
    router.replace("/portal/reports/excel");
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Management Portal", href: "/portal/dashboard" },
              { label: "Daily Progress Reports", href: "/portal/reports/daily" },
              { label: "Excel Import" },
            ]}
          />
        }
        title="Excel Import"
        subtitle="Upload the departmental Daily/Weekly Progress sheet, review the extraction, then confirm"
      />
      {validBatchId ? (
        <ReviewStep batchId={validBatchId} onExit={backToUpload} />
      ) : (
        <UploadStep onUploaded={openBatch} />
      )}
    </div>
  );
}
