"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Option, Project } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge, DelayBadge } from "@/components/shared/StatusBadge";
import { ProgressBar } from "@/components/shared/MetricStrip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProjectForm, type ProjectFormValues } from "@/features/projects/ProjectForm";

type SortKey = "project_code" | "target_date" | "status";

function ProjectsPageInner() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState(searchParams.get("search") ?? "");
  const [division, setDivision] = React.useState(searchParams.get("division") ?? "");
  const [category, setCategory] = React.useState(searchParams.get("category") ?? "");
  const [status, setStatus] = React.useState(searchParams.get("status") ?? "");
  const [overdueOnly, setOverdueOnly] = React.useState(searchParams.get("overdue") === "1");
  const [ordering, setOrdering] = React.useState<SortKey>("project_code");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [createOpen, setCreateOpen] = React.useState(false);
  const { can } = useAuth();
  const [formError, setFormError] = React.useState<string | null>(null);

  const { data: options } = useOptions();
  const { data: divisionsData } = useDivisions();

  const divisionOptions: Option[] = React.useMemo(
    () =>
      (divisionsData?.divisions ?? [])
        .filter((row) => row.unit_type !== "headquarters")
        .map((row) => ({ value: String(row.id), label: row.name })),
    [divisionsData],
  );

  const params = React.useMemo(
    () => ({
      search: search || undefined,
      division: division || undefined,
      category: category || undefined,
      status: status || undefined,
      overdue: overdueOnly ? "1" : undefined,
      ordering: `${sortDir === "desc" ? "-" : ""}${ordering}`,
    }),
    [search, division, category, status, overdueOnly, ordering, sortDir],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["projects", params],
    queryFn: () => api.get<Project[]>("/projects/", { query: params }),
  });

  const createMutation = useMutation({
    mutationFn: (values: ProjectFormValues) => api.post<Project>("/projects/", values),
    onSuccess: async () => {
      setCreateOpen(false);
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      await queryClient.invalidateQueries({ queryKey: ["hq-dashboard"] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.detail : "Could not save the project.");
    },
  });

  const toggleSort = (key: SortKey) => {
    if (ordering === key) setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    else {
      setOrdering(key);
      setSortDir("asc");
    }
  };

  const sortIndicator = (key: SortKey) =>
    ordering === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  const projects = data ?? [];
  const hasFilters = Boolean(search || division || category || status || overdueOnly);

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "All Projects" }]} />
        }
        title={can("dashboard.view_zone") ? "All Projects" : "My Projects"}
        subtitle="Projects within your active assignment"
        actions={
          <>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
            >
              Refresh
            </button>
            {can("projects.create") && <button
              type="button"
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="size-4" />
              Add Project
            </button>}
          </>
        }
      />

      <Toolbar>
        <div className="relative min-w-56 flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a97a4]" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search code or project name…"
            aria-label="Search projects"
            className="h-8 w-full rounded-[3px] border border-input bg-white pl-8 pr-2.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
          />
        </div>
        <SelectControl
          value={division}
          onChange={setDivision}
          options={divisionOptions}
          placeholder="All divisions"
          className="w-48"
          aria-label="Filter by division"
        />
        <SelectControl
          value={category}
          onChange={setCategory}
          options={options?.project_categories ?? []}
          placeholder="All categories"
          className="w-48"
          aria-label="Filter by category"
        />
        <SelectControl
          value={status}
          onChange={setStatus}
          options={options?.project_statuses ?? []}
          placeholder="All statuses"
          className="w-40"
          aria-label="Filter by status"
        />
        <label className="mb-1.5 flex cursor-pointer items-center gap-1.5 text-[12.5px] text-foreground">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(event) => setOverdueOnly(event.target.checked)}
            className="size-3.5 accent-[#245b89]"
          />
          Overdue only
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDivision("");
              setCategory("");
              setStatus("");
              setOverdueOnly(false);
            }}
            className="mb-0.5 h-8 rounded-[3px] px-2.5 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
          >
            Clear
          </button>
        ) : null}
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : `${projects.length} project${projects.length === 1 ? "" : "s"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell className="border-0">
          <DataTable
            headers={[
              <button key="code" type="button" onClick={() => toggleSort("project_code")} className="uppercase tracking-[0.03em] hover:text-primary">
                Project{sortIndicator("project_code")}
              </button>,
              "Division",
              "Category",
              <button key="status" type="button" onClick={() => toggleSort("status")} className="uppercase tracking-[0.03em] hover:text-primary">
                Status{sortIndicator("status")}
              </button>,
              "Priority",
              <button key="target" type="button" onClick={() => toggleSort("target_date")} className="uppercase tracking-[0.03em] hover:text-primary">
                Target date{sortIndicator("target_date")}
              </button>,
              "Progress",
              "Activities",
              "Latest report",
              "",
            ]}
            minWidth={1100}
          >
            {isLoading ? (
              <LoadingRows columns={10} rows={8} />
            ) : isError ? (
              <tr>
                <td colSpan={10}>
                  <EmptyState
                    title="Could not load projects"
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
            ) : projects.length === 0 ? (
              <tr>
                <td colSpan={10}>
                  <EmptyState
                    title={hasFilters ? "No projects match these filters" : "No projects yet"}
                    description={
                      hasFilters
                        ? "Adjust or clear the filters to see more projects."
                        : "Create a project or run the demonstration seed command."
                    }
                    action={
                      hasFilters ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch("");
                            setDivision("");
                            setCategory("");
                            setStatus("");
                            setOverdueOnly(false);
                          }}
                          className="h-8 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium"
                        >
                          Clear filters
                        </button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              projects.map((project) => {
                const days = project.target_date
                  ? Math.round(
                      (new Date(`${project.target_date}T00:00:00`).getTime() -
                        Date.now()) /
                        86_400_000,
                    )
                  : null;
                return (
                  <tr key={project.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                    <td className="px-3 py-2.5 pl-4">
                      <Link href={`/portal/projects/${project.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                        {project.project_code}
                      </Link>
                      <div className="max-w-72 truncate text-[12px] text-muted-foreground">
                        {project.project_name}
                      </div>
                    </td>
                    <TextCell className="text-muted-foreground">{project.division_code}</TextCell>
                    <TextCell className="text-muted-foreground">{project.category_label}</TextCell>
                    <TextCell>
                      <StatusBadge status={project.status} label={project.status_label} />
                    </TextCell>
                    <TextCell className="text-muted-foreground">{project.priority_label}</TextCell>
                    <TextCell className="num">
                      {formatDate(project.target_date)}
                      {project.target_date && project.is_overdue && days !== null ? (
                        <div className="mt-0.5">
                          <DelayBadge days={days < 0 ? Math.abs(days) : 0} />
                        </div>
                      ) : null}
                      {!project.target_date ? (
                        <div className="text-[11.5px] text-muted-foreground">not set</div>
                      ) : null}
                    </TextCell>
                    <td className="w-36 px-3 py-2.5">
                      <ProgressBar value={project.indicative_progress} showLabel />
                    </td>
                    <TextCell className="num text-muted-foreground">
                      {project.active_activity_count}/{project.total_activity_count}
                    </TextCell>
                    <TextCell className="text-muted-foreground">
                      {formatDate(project.latest_report_date)}
                    </TextCell>
                    <td className="px-3 py-2.5 pr-4 text-right">
                      <Link
                        href={`/portal/projects/${project.id}`}
                        className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                      >
                        Open <ArrowRight className="size-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </DataTable>
        </TableShell>
      </Panel>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Add Project</DialogTitle>
            <DialogDescription>
              Create a new project record. Activities and daily progress can be added afterwards.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-y-auto pr-1">
            <ProjectForm
              divisions={divisionOptions}
              categories={options?.project_categories ?? []}
              statuses={options?.project_statuses ?? []}
              priorities={options?.project_priorities ?? []}
              onSubmit={async (values) => {
                await createMutation.mutateAsync(values);
              }}
              submitting={createMutation.isPending}
              error={formError}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded bg-[#eef1f4]" />
          <div className="h-72 animate-pulse rounded bg-[#eef1f4]" />
        </div>
      }
    >
      <ProjectsPageInner />
    </React.Suspense>
  );
}
