"use client";

import Link from "next/link";
import { useDivisions } from "@/lib/hooks";
import { formatDate, formatNumber } from "@/lib/format";
import type { DivisionRow } from "@/lib/api/types";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { Button } from "@/components/ui/button";

type DivisionListRow = DivisionRow & {
  deputy_cste: string | null;
  sse_count: number;
  pending_reports: number;
};

export default function DivisionsPage() {
  const { data, isLoading, isError, error, refetch } = useDivisions();
  const rows = (data?.divisions.filter((row) => row.unit_type === "division") ?? []) as DivisionListRow[];

  return (
    <div>
      <PageHeader
        title="Divisions"
        subtitle={`East Central Railway · ${rows.length} authorised division${rows.length === 1 ? "" : "s"}`}
        actions={
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Refresh
          </Button>
        }
      />

      <Panel title="Division performance" description="All figures are derived from recorded projects and reports" flush>
        <TableShell className="border-0">
          <DataTable
            headers={[
              "Division",
              "Deputy CSTE",
              "SSEs",
              "Active",
              "Delayed",
              "Pending reports",
              "Progress",
              "Latest report",
            ]}
            minWidth={980}
          >
            {isLoading ? (
              <LoadingRows columns={8} rows={5} />
            ) : isError ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    title="Could not load divisions"
                    description={(error as Error)?.message}
                    action={
                      <Button variant="outline" size="sm" onClick={() => void refetch()}>
                        Try again
                      </Button>
                    }
                  />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState title="No divisions found" description="Run the demonstration seed to populate organisational data." />
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                >
                  <td className="px-3 py-3 pl-4">
                    <Link
                      href={`/portal/divisions/${row.id}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {row.name}
                    </Link>
                    <span className="ml-2 text-[11.5px] text-muted-foreground">{row.code}</span>
                  </td>
                  <TextCell className="whitespace-nowrap">
                    {row.deputy_cste ?? <span className="text-muted-foreground">—</span>}
                  </TextCell>
                  <NumericCell>{formatNumber(row.sse_count)}</NumericCell>
                  <NumericCell>{formatNumber(row.active_projects)}</NumericCell>
                  <NumericCell>
                    <span className={row.delayed_projects > 0 ? "font-medium text-[#b42318]" : "text-muted-foreground"}>
                      {row.delayed_projects}
                    </span>
                  </NumericCell>
                  <NumericCell>
                    <span className={row.pending_reports > 0 ? "font-medium text-[#996515]" : "text-muted-foreground"}>
                      {row.pending_reports}
                    </span>
                  </NumericCell>
                  <td className="w-44 px-3 py-3">
                    <ProgressBar value={row.indicative_progress} showLabel overdue={row.delayed_projects > 0} />
                  </td>
                  <TextCell className="whitespace-nowrap text-muted-foreground">{formatDate(row.latest_report_date)}</TextCell>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </Panel>

      <p className="mt-3 text-[12px] text-muted-foreground">
        Indicative progress is the unweighted average of measurable activity completion percentages across each division&apos;s projects.
      </p>
    </div>
  );
}
