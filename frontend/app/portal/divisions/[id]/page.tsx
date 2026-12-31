"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DivisionDashboard } from "@/lib/api/types";
import { useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { StatBoxes } from "@/components/shared/StatBox";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";

export default function DivisionDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const { data: options } = useOptions();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["division-dashboard", id, category, status],
    queryFn: () =>
      api.get<DivisionDashboard>(`/divisions/${id}/dashboard/`, {
        query: { category: category || undefined, status: status || undefined },
      }),
    enabled: Boolean(id),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded bg-[#eef1f4]" />
        <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
        <div className="h-64 animate-pulse rounded bg-[#eef1f4]" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Panel>
        <EmptyState
          title="Could not load this division"
          description={(error as Error)?.message ?? "Division not found."}
            action={
              <Link href="/portal/divisions" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Back to divisions
              </Link>
            }
        />
      </Panel>
    );
  }

  const division = data.division;

  return (
    <div>
      <PageHeader
        title={division.name}
        subtitle={
          <>
            {division.code} · Divisional S&amp;T monitoring
            {division.description ? ` · ${division.description}` : ""}
          </>
        }
        actions={
          <>
            <span className="text-[12px] text-muted-foreground num">
              {formatDateTime(data.generated_at)}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              aria-label="Refresh division dashboard"
            >
              <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      <ReviewLinks division={division.id} />
      <Toolbar>
        <div className="flex flex-col gap-1">
          <label htmlFor="div-category" className="text-[12px] font-medium text-[#495869]">
            Category
          </label>
          <SelectControl
            id="div-category"
            value={category}
            onChange={setCategory}
            options={options?.project_categories ?? []}
            placeholder="All categories"
            className="w-52"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="div-status" className="text-[12px] font-medium text-[#495869]">
            Status
          </label>
          <SelectControl
            id="div-status"
            value={status}
            onChange={setStatus}
            options={options?.project_statuses ?? []}
            placeholder="All statuses"
            className="w-44"
          />
        </div>
        <div className="mb-0.5 ml-auto text-[11.5px] text-muted-foreground">
          Indicative division progress:{" "}
          <span className="num font-medium text-foreground">
            {data.indicative_progress === null ? "—" : `${data.indicative_progress.toFixed(1)}%`}
          </span>
        </div>
      </Toolbar>

      <StatBoxes
        items={[
          {
            label: "Total projects",
            value: formatNumber(data.metrics.total_projects),
            href: `/portal/projects?division=${division.id}`,
          },
          {
            label: "Active",
            value: formatNumber(data.metrics.active_projects),
            tone: "info",
            href: `/portal/projects?division=${division.id}&status=in_progress`,
          },
          {
            label: "Completed",
            value: formatNumber(data.metrics.completed_projects),
            tone: "success",
            href: `/portal/projects?division=${division.id}&status=completed`,
          },
          {
            label: "Delayed",
            value: formatNumber(data.metrics.delayed_projects),
            tone: data.metrics.delayed_projects > 0 ? "critical" : "neutral",
            href: `/portal/projects?division=${division.id}&overdue=1`,
          },
          {
            label: "Reports pending",
            value: formatNumber(data.metrics.reports_pending),
            hint: `${data.metrics.reports_submitted} of ${data.metrics.reports_expected} submitted`,
            tone: data.metrics.reports_pending > 0 ? "warning" : "success",
            href: `/portal/reports/daily?division=${division.id}`,
          },
          {
            label: "On hold",
            value: formatNumber(data.metrics.on_hold_projects),
            tone: data.metrics.on_hold_projects > 0 ? "warning" : "neutral",
            href: `/portal/projects?division=${division.id}&status=on_hold`,
          },
        ]}
      />

      <div className="mb-4">
        <Panel
          title="Project portfolio"
          description="Click a project to open its detail page"
          actions={
            <Link
              href={`/portal/projects?division=${division.id}`}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
            >
              Open project list <ArrowRight className="size-3.5" />
            </Link>
          }
          flush
        >
          <TableShell className="border-0" maxHeight="440px">
            <DataTable
              headers={[
                "Project",
                "Category",
                "Status",
                "Priority",
                "Target date",
                "Progress",
                "Latest report",
                "Contractor",
              ]}
              minWidth={980}
            >
              {data.projects.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <EmptyState title="No projects match these filters" />
                  </td>
                </tr>
              ) : (
                data.projects.map((project) => (
                  <tr key={project.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                    <td className="px-3 py-2.5 pl-4">
                      <Link href={`/portal/projects/${project.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                        {project.project_code}
                      </Link>
                      <div className="text-[12px] text-muted-foreground">{project.project_name}</div>
                    </td>
                    <TextCell className="text-muted-foreground">{project.category_label}</TextCell>
                    <TextCell>
                      <StatusBadge status={project.status} label={project.status_label} />
                      {project.is_overdue ? (
                        <span className="ml-1.5 inline-flex items-center text-[11.5px] font-medium text-[#b42318]">
                          overdue
                        </span>
                      ) : null}
                    </TextCell>
                    <TextCell>
                      <StatusBadge status={project.priority} />
                    </TextCell>
                    <TextCell className="num">{formatDate(project.target_date)}</TextCell>
                    <td className="w-40 px-3 py-2.5">
                      <ProgressBar value={project.indicative_progress} showLabel overdue={project.is_overdue} onHold={project.status === "on_hold"} />
                    </td>
                    <TextCell className="text-muted-foreground">{formatDate(project.latest_report_date)}</TextCell>
                    <TextCell className="text-muted-foreground">{project.contractor_name ?? "—"}</TextCell>
                  </tr>
                ))
              )}
            </DataTable>
          </TableShell>
        </Panel>
      </div>

    </div>
  );
}

function ReviewLinks({division}: {division:number}) {
  const {can} = useAuth();
  return <div className="mb-3 flex flex-wrap gap-4 text-[13px] font-medium text-primary">
    {can("dpr.verify") && <Link href={`/portal/reports/daily?division=${division}&status=submitted`}>Awaiting verification →</Link>}
    {can("dpr.approve") && <Link href={`/portal/reports/daily?division=${division}&status=reviewed`}>Awaiting approval →</Link>}
    {can("weekly.view") && <Link href={`/portal/reports/weekly?division=${division}`}>Weekly progress →</Link>}
  </div>;
}
