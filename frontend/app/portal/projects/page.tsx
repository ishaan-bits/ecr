"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, EllipsisVertical, Pencil, Plus, RefreshCw } from "lucide-react";
import { cn } from "cn";
import { api, ApiError } from "@/lib/api/client";
import type { Option, Project } from "@/lib/api/types";
import { useDivisions, useOptions } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, SearchInput, EmptyState, LoadingRows } from "@/components/shared/Controls";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProjectForm, projectToFormValues, type ProjectFormValues } from "@/features/projects/ProjectForm";

type SortKey = "project_code" | "target_date" | "status";

function ProjectsPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState(searchParams.get("search") ?? "");
  const [division, setDivision] = React.useState(searchParams.get("division") ?? "");
  const [category, setCategory] = React.useState(searchParams.get("category") ?? "");
  const [status, setStatus] = React.useState(searchParams.get("status") ?? "");
  const [overdueOnly, setOverdueOnly] = React.useState(searchParams.get("overdue") === "1");
  const [ordering, setOrdering] = React.useState<SortKey>("project_code");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState<Project | null>(null);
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

  const updateMutation = useMutation({
    mutationFn: (args: { id: number; values: ProjectFormValues }) =>
      api.patch(`/projects/${args.id}/`, args.values),
    onSuccess: async () => {
      setEditTarget(null);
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

  const resetFilters = () => {
    setSearch("");
    setDivision("");
    setCategory("");
    setStatus("");
    setOverdueOnly(false);
  };

  const sortButton = (key: SortKey, label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => toggleSort(key)}
      className="transition-colors duration-150 hover:text-primary"
    >
      {label}
      {sortIndicator(key)}
    </button>
  );

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle={
          isLoading
            ? "Loading projects…"
            : `${projects.length} authorised project${projects.length === 1 ? "" : "s"}${
                isFetching ? " · updating…" : ""
              }`
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => void refetch()}
              aria-label="Refresh projects"
            >
              <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
              Refresh
            </Button>
            {can("projects.create") && (
              <Button
                onClick={() => {
                  setFormError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="size-4" />
                New project
              </Button>
            )}
          </>
        }
      />

      <Toolbar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search code or project name…"
          className="w-64"
        />
        <SelectControl
          value={division}
          onChange={setDivision}
          options={divisionOptions}
          placeholder="All divisions"
          className="w-44"
          aria-label="Filter by division"
        />
        <SelectControl
          value={category}
          onChange={setCategory}
          options={options?.project_categories ?? []}
          placeholder="All categories"
          className="w-44"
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
        <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-foreground">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(event) => setOverdueOnly(event.target.checked)}
            className="size-3.5 accent-[#245f93]"
          />
          Overdue only
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={resetFilters}
            className="h-10 rounded-md px-2.5 text-[13px] text-muted-foreground transition-colors duration-150 hover:text-foreground hover:underline"
          >
            Reset filters
          </button>
        ) : null}
      </Toolbar>

      <Panel flush>
        <TableShell className="border-0">
          <DataTable
            headers={[
              sortButton("project_code", "Project"),
              "Division",
              "Category",
              "Responsible officer",
              "Progress",
              sortButton("target_date", "Target date"),
              sortButton("status", "Status"),
              <span key="actions" className="sr-only">
                Actions
              </span>,
            ]}
            minWidth={1040}
          >
            {isLoading ? (
              <LoadingRows columns={8} rows={8} />
            ) : isError ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    title="Could not load projects"
                    description={(error as Error)?.message}
                    action={
                      <Button size="sm" onClick={() => void refetch()}>
                        Try again
                      </Button>
                    }
                  />
                </td>
              </tr>
            ) : projects.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    title={hasFilters ? "No projects match these filters" : "No projects yet"}
                    description={
                      hasFilters
                        ? "Adjust or clear the filters to see more projects."
                        : "Create a project or run the demonstration seed command."
                    }
                    action={
                      hasFilters ? (
                        <Button variant="outline" size="sm" onClick={resetFilters}>
                          Clear filters
                        </Button>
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
                  <tr
                    key={project.id}
                    onClick={() => router.push(`/portal/projects/${project.id}`)}
                    className="cursor-pointer border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                  >
                    <td className="py-2.5 pl-4 pr-3">
                      <Link
                        href={`/portal/projects/${project.id}`}
                        onClick={(event) => event.stopPropagation()}
                        className="font-medium text-foreground underline-offset-2 hover:underline"
                      >
                        {project.project_name}
                      </Link>
                      <div className="num text-[11.5px] text-muted-foreground">
                        {project.project_code}
                      </div>
                    </td>
                    <TextCell className="text-muted-foreground">{project.division_code}</TextCell>
                    <TextCell className="text-muted-foreground">{project.category_label}</TextCell>
                    <TextCell>
                      {project.responsible_officer_name ?? (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TextCell>
                    <td className="w-40 px-3 py-2.5">
                      <ProgressBar value={project.indicative_progress} showLabel overdue={project.is_overdue} onHold={project.status === "on_hold"} />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="num whitespace-nowrap">{formatDate(project.target_date)}</span>
                      {project.target_date && project.is_overdue && days !== null ? (
                        <div className="mt-0.5">
                          <DelayBadge days={days < 0 ? Math.abs(days) : 0} />
                        </div>
                      ) : null}
                      {!project.target_date ? (
                        <div className="text-[11.5px] text-muted-foreground">not set</div>
                      ) : null}
                    </td>
                    <TextCell>
                      <StatusBadge status={project.status} label={project.status_label} />
                    </TextCell>
                    <td
                      className="px-3 py-2.5 pr-4 text-right"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`Actions for ${project.project_code}`}
                          className="inline-flex size-8 items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
                        >
                          <EllipsisVertical className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => router.push(`/portal/projects/${project.id}`)}
                          >
                            <ArrowRight className="mr-1.5 size-3.5" />
                            Open
                          </DropdownMenuItem>
                          {can("projects.edit") ? (
                            <DropdownMenuItem
                              onClick={() => {
                                setFormError(null);
                                setEditTarget(project);
                              }}
                            >
                              <Pencil className="mr-1.5 size-3.5" />
                              Edit
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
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
            <DialogTitle>New project</DialogTitle>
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

      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit project</DialogTitle>
            <DialogDescription>
              {editTarget ? `${editTarget.project_code} — update project details.` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-y-auto pr-1">
            {editTarget ? (
              <ProjectForm
                initialValues={projectToFormValues(editTarget)}
                divisions={
                  options
                    ? [{ value: String(editTarget.division), label: editTarget.division_name }]
                    : []
                }
                categories={options?.project_categories ?? []}
                statuses={options?.project_statuses ?? []}
                priorities={options?.project_priorities ?? []}
                onSubmit={async (values) => {
                  if (!editTarget) return;
                  await updateMutation.mutateAsync({ id: editTarget.id, values });
                }}
                submitting={updateMutation.isPending}
                error={formError}
              />
            ) : null}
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
        <div className="space-y-4">
          <div className="h-16 animate-pulse rounded-lg bg-[#eef1f4]" />
          <div className="h-12 animate-pulse rounded-lg bg-[#eef1f4]" />
          <div className="h-72 animate-pulse rounded-lg bg-[#eef1f4]" />
        </div>
      }
    >
      <ProjectsPageInner />
    </React.Suspense>
  );
}
