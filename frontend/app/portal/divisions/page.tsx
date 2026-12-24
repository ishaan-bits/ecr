"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useDivisions } from "@/lib/hooks";
import { formatDate, formatNumber } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { ProgressBar } from "@/components/shared/MetricStrip";

export default function DivisionsPage() {
  const { data, isLoading, isError, error, refetch } = useDivisions();
  const rows = data?.divisions.filter(row => row.unit_type === "division") ?? [];
  const hq = data?.divisions.find(row => row.unit_type === "headquarters");

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Divisions" }]} />
        }
        title="Divisions"
        subtitle={`East Central Railway · ${rows.length} authorised division${rows.length === 1 ? "" : "s"}`}
        actions={
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
          >
            Refresh
          </button>
        }
      />

      {hq && <Panel className="mb-4" title={hq.name}><Link href="/portal/headquarters" className="text-sm text-primary">Headquarters overview · {hq.total_projects} headquarters projects</Link></Panel>}
      <Panel title="Division overview" description="All figures are derived from recorded projects and reports" flush>
        <TableShell className="border-0">
          <DataTable
            headers={[
              "Division",
              "Code",
              "Total projects",
              "Active",
              "Completed",
              "Delayed",
              "Indicative progress",
              "Latest report",
              "",
            ]}
            minWidth={920}
          >
            {isLoading ? (
              <LoadingRows columns={9} rows={5} />
            ) : isError ? (
              <tr>
                <td colSpan={9}>
                  <EmptyState
                    title="Could not load divisions"
                    description={(error as Error)?.message}
                    action={
                      <button
                        type="button"
                        onClick={() => void refetch()}
                        className="h-8 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
                      >
                        Try again
                      </button>
                    }
                  />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <EmptyState title="No divisions found" description="Run the demonstration seed to populate organisational data." />
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <td className="px-3 py-3 pl-4">
                    <Link
                      href={row.unit_type === "headquarters" ? "/portal/dashboard" : `/portal/divisions/${row.id}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {row.name}
                    </Link>
                    {row.unit_type === "headquarters" ? (
                      <span className="ml-2 rounded-[3px] border border-border bg-[#f7f9fb] px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        Headquarters
                      </span>
                    ) : null}
                  </td>
                  <TextCell className="text-muted-foreground">{row.code}</TextCell>
                  <NumericCell>{formatNumber(row.total_projects)}</NumericCell>
                  <NumericCell>{formatNumber(row.active_projects)}</NumericCell>
                  <NumericCell>{formatNumber(row.completed_projects)}</NumericCell>
                  <NumericCell>
                    <span className={row.delayed_projects > 0 ? "font-medium text-[#b42318]" : "text-muted-foreground"}>
                      {row.delayed_projects}
                    </span>
                  </NumericCell>
                  <td className="w-44 px-3 py-3">
                    <ProgressBar value={row.indicative_progress} showLabel />
                  </td>
                  <TextCell className="text-muted-foreground">{formatDate(row.latest_report_date)}</TextCell>
                  <td className="px-3 py-3 pr-4 text-right">
                    <Link
                      href={row.unit_type === "headquarters" ? "/portal/dashboard" : `/portal/divisions/${row.id}`}
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                    >
                      View <ArrowRight className="size-3.5" />
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </Panel>

      <p className="mt-3 text-[12px] text-muted-foreground">
        Indicative progress is the unweighted average of measurable activity completion percentages
        for the projects of each division (capped at 100% per activity). Units of measurement are
        never summed across activities.
      </p>
    </div>
  );
}
