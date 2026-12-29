"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { ProjectActivity, ProjectDashboard, SettingsOptions } from "@/lib/api/types";
import { useOptions } from "@/lib/hooks";
import { formatDate, formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { MetricStrip, ProgressBar } from "@/components/shared/MetricStrip";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, Field, SelectControl, TextInput } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge, DelayBadge } from "@/components/shared/StatusBadge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProjectForm, projectToFormValues } from "@/features/projects/ProjectForm";

/* -------------------------------------------------------------------------- */
/* Activity form                                                              */
/* -------------------------------------------------------------------------- */

interface ActivityFormValues {
  activity_code: string;
  activity_name: string;
  unit: string;
  total_quantity: string;
  opening_completed: string;
  opening_reference_date: string;
  target_date: string;
  status: string;
  display_order: string;
  description: string;
  remarks: string;
}

function ActivityDialog({
  open,
  onOpenChange,
  projectId,
  activity,
  options,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  activity?: ProjectActivity | null;
  options: SettingsOptions | undefined;
  onSaved: () => void;
}) {
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [values, setValues] = React.useState<ActivityFormValues>({
    activity_code: "",
    activity_name: "",
    unit: "",
    total_quantity: "",
    opening_completed: "0",
    opening_reference_date: "",
    target_date: "",
    status: "not_started",
    display_order: "1",
    description: "",
    remarks: "",
  });

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (activity) {
      setValues({
        activity_code: activity.activity_code,
        activity_name: activity.activity_name,
        unit: String(activity.unit),
        total_quantity: String(activity.total_quantity),
        opening_completed: String(activity.opening_completed),
        opening_reference_date: activity.opening_reference_date ?? "",
        target_date: activity.target_date ?? "",
        status: activity.status,
        display_order: String(activity.display_order),
        description: activity.description ?? "",
        remarks: activity.remarks ?? "",
      });
    } else {
      setValues({
        activity_code: "",
        activity_name: "",
        unit: options?.units_of_measure[0] ? String(options.units_of_measure[0].id) : "",
        total_quantity: "",
        opening_completed: "0",
        opening_reference_date: "",
        target_date: "",
        status: "not_started",
        display_order: "1",
        description: "",
        remarks: "",
      });
    }
  }, [open, activity, options]);

  const set = (key: keyof ActivityFormValues, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!values.activity_code.trim() || !values.activity_name.trim()) {
      setError("Activity code and name are required.");
      return;
    }
    if (!values.unit) {
      setError("Select a unit of measurement.");
      return;
    }
    const total = Number(values.total_quantity);
    if (values.total_quantity === "" || Number.isNaN(total) || total < 0) {
      setError("Total planned quantity must be zero or a positive number.");
      return;
    }
    const opening = Number(values.opening_completed || "0");
    if (Number.isNaN(opening) || opening < 0) {
      setError("Opening completed quantity cannot be negative.");
      return;
    }
    if (opening > total && total > 0) {
      setError("Opening completed quantity cannot exceed the total planned quantity.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        activity_code: values.activity_code.trim(),
        activity_name: values.activity_name.trim(),
        unit: Number(values.unit),
        total_quantity: total,
        opening_completed: opening,
        opening_reference_date: values.opening_reference_date || null,
        target_date: values.target_date || null,
        status: values.status,
        display_order: Number(values.display_order || "1"),
        description: values.description,
        remarks: values.remarks,
        is_active: true,
      };
      if (activity) {
        await api.patch(`/activities/${activity.id}/`, payload);
      } else {
        await api.post(`/projects/${projectId}/activities/`, payload);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not save the activity.");
    } finally {
      setSaving(false);
    }
  };

  const selectedUnit = options?.units_of_measure.find((u) => String(u.id) === values.unit);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{activity ? "Edit Activity" : "Add Activity"}</DialogTitle>
          <DialogDescription>
            Activities are the measurable work items against which daily progress is recorded.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {error ? (
            <div className="rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3 py-2 text-[12.5px] text-[#b42318]">
              {error}
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Activity code" htmlFor="act-code">
              <TextInput
                id="act-code"
                value={values.activity_code}
                onChange={(event) => set("activity_code", event.target.value)}
                placeholder="e.g. A-01"
              />
            </Field>
            <Field label="Activity name" htmlFor="act-name">
              <TextInput
                id="act-name"
                value={values.activity_name}
                onChange={(event) => set("activity_name", event.target.value)}
                placeholder="e.g. Signalling cable laying"
              />
            </Field>
            <Field label="Unit of measurement" htmlFor="act-unit">
              <SelectControl
                id="act-unit"
                value={values.unit}
                onChange={(value) => set("unit", value)}
                options={(options?.units_of_measure ?? []).map((unit) => ({
                  value: String(unit.id),
                  label: `${unit.name} (${unit.symbol || unit.code})`,
                }))}
                placeholder="Select unit…"
              />
            </Field>
            <Field label={`Total planned quantity${selectedUnit ? ` (${selectedUnit.symbol || selectedUnit.code})` : ""}`} htmlFor="act-total">
              <TextInput
                id="act-total"
                type="number"
                step="0.001"
                min="0"
                value={values.total_quantity}
                onChange={(event) => set("total_quantity", event.target.value)}
              />
            </Field>
            <Field
              label="Opening completed quantity"
              htmlFor="act-opening"
              hint="Work completed before digital reporting began"
            >
              <TextInput
                id="act-opening"
                type="number"
                step="0.001"
                min="0"
                value={values.opening_completed}
                onChange={(event) => set("opening_completed", event.target.value)}
              />
            </Field>
            <Field label="Opening balance reference date" htmlFor="act-ref">
              <TextInput
                id="act-ref"
                type="date"
                value={values.opening_reference_date}
                onChange={(event) => set("opening_reference_date", event.target.value)}
              />
            </Field>
            <Field label="Target completion date" htmlFor="act-target">
              <TextInput
                id="act-target"
                type="date"
                value={values.target_date}
                onChange={(event) => set("target_date", event.target.value)}
              />
            </Field>
            <Field label="Status" htmlFor="act-status">
              <SelectControl
                id="act-status"
                value={values.status}
                onChange={(value) => set("status", value)}
                options={options?.activity_statuses ?? []}
              />
            </Field>
            <Field label="Display order" htmlFor="act-order">
              <TextInput
                id="act-order"
                type="number"
                min="1"
                value={values.display_order}
                onChange={(event) => set("display_order", event.target.value)}
              />
            </Field>
          </div>
          <Field label="Description" htmlFor="act-description">
            <textarea
              id="act-description"
              rows={2}
              value={values.description}
              onChange={(event) => set("description", event.target.value)}
              className="w-full rounded-md border border-border-strong bg-white px-2.5 py-1.5 text-[13.5px] placeholder:text-[#8a97a4] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
            />
          </Field>
          <Field label="Remarks" htmlFor="act-remarks">
            <textarea
              id="act-remarks"
              rows={2}
              value={values.remarks}
              onChange={(event) => set("remarks", event.target.value)}
              className="w-full rounded-md border border-border-strong bg-white px-2.5 py-1.5 text-[13.5px] placeholder:text-[#8a97a4] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
            />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : activity ? "Save changes" : "Add activity"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const tabTriggerClass =
  "rounded-none border-b-2 border-transparent px-2.5 text-[13.5px] font-normal " +
  "text-muted-foreground transition-colors duration-150 hover:text-foreground after:hidden " +
  "data-active:border-b-[#245f93] data-active:bg-transparent data-active:font-medium data-active:text-foreground";

/* -------------------------------------------------------------------------- */
/* Project detail                                                             */
/* -------------------------------------------------------------------------- */

export default function ProjectDetailPage() {
  const { can } = useAuth();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const projectId = params.id;

  const [tab, setTab] = React.useState("overview");
  const [editOpen, setEditOpen] = React.useState(false);
  const [editError, setEditError] = React.useState<string | null>(null);
  const [activityDialog, setActivityDialog] = React.useState<{
    open: boolean;
    activity: ProjectActivity | null;
  }>({ open: false, activity: null });

  const { data: options } = useOptions();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["project-dashboard", projectId],
    queryFn: () => api.get<ProjectDashboard>(`/projects/${projectId}/dashboard/`),
    enabled: Boolean(projectId),
  });

  const updateMutation = useMutation({
    mutationFn: (values: ReturnType<typeof projectToFormValues>) =>
      api.patch(`/projects/${projectId}/`, values),
    onSuccess: async () => {
      setEditOpen(false);
      setEditError(null);
      await queryClient.invalidateQueries({ queryKey: ["project-dashboard", projectId] });
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => setEditError(err instanceof ApiError ? err.detail : "Could not save changes."),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-16 animate-pulse rounded-lg bg-[#eef1f4]" />
        <div className="h-24 animate-pulse rounded-lg bg-[#eef1f4]" />
        <div className="h-64 animate-pulse rounded-lg bg-[#eef1f4]" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Panel>
        <EmptyState
          title="Could not load this project"
          description={(error as Error)?.message ?? "Project not found."}
          action={
            <Link
              href="/portal/projects"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Back to projects
            </Link>
          }
        />
      </Panel>
    );
  }

  const project = data.project;
  const activities = data.activities;
  const measurable = activities.filter((activity) => activity.completion_percent !== null);
  const targetDays = project.target_date
    ? Math.round(
        (new Date(`${project.target_date}T00:00:00`).getTime() - Date.now()) / 86_400_000,
      )
    : null;

  return (
    <div>
      <PageHeader
        title={project.project_name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="num font-medium text-foreground">{project.project_code}</span>
            <StatusBadge status={project.status} label={project.status_label} />
            {project.is_overdue && targetDays !== null ? (
              <DelayBadge days={-targetDays} />
            ) : null}
            <span className="text-muted-foreground">
              {project.division_name} ({project.division_code}) · {project.category_label}
              {project.section_name ? ` · ${project.section_name}` : ""}
            </span>
          </span>
        }
        actions={
          <>
            {can("dpr.create") && (
              <Button
                onClick={() => router.push(`/portal/reports/daily/entry?project=${project.id}`)}
              >
                <ClipboardList className="size-3.5" />
                Record progress
              </Button>
            )}
            {can("excel_import.upload") && (
              <Button variant="outline" onClick={() => router.push("/portal/reports/excel")}>
                <FileSpreadsheet className="size-3.5" />
                Upload Excel
              </Button>
            )}
            {can("projects.edit") && (
              <Button
                variant="outline"
                onClick={() => {
                  setEditError(null);
                  setEditOpen(true);
                }}
              >
                <Pencil className="size-3.5" />
                Edit
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void refetch()}
              aria-label="Refresh project"
            >
              <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
          </>
        }
      />

      <MetricStrip
        className="mb-4"
        items={[
          {
            label: "Indicative progress",
            value: data.indicative_progress === null ? "—" : formatPercent(data.indicative_progress),
            tone: "info",
            hint: "Average of activities",
          },
          {
            label: "Activities",
            value: `${activities.filter((a) => a.is_active).length}`,
            hint: `${measurable.length} measurable`,
          },
          {
            label: "Target completion",
            value: project.target_date ? formatDate(project.target_date).replace(/ \d{4}$/, "") : "—",
            hint: project.target_date ? formatDate(project.target_date).slice(-4) : "not set",
            tone: project.is_overdue ? "critical" : "default",
          },
          {
            label: "Start date",
            value: project.start_date ? formatDate(project.start_date).replace(/ \d{4}$/, "") : "—",
            hint: project.start_date ? formatDate(project.start_date).slice(-4) : "",
          },
          {
            label: "Latest report",
            value: project.latest_report_date
              ? formatDate(project.latest_report_date).replace(/ \d{4}$/, "")
              : "—",
            hint: project.latest_report_date ? formatDate(project.latest_report_date).slice(-4) : "none yet",
          },
          {
            label: "Contractor",
            value: project.contractor_name ? "Assigned" : "None",
            hint: project.contractor_name ?? "Not assigned",
          },
          {
            label: "Responsible officer",
            value: project.responsible_officer_name ? "Assigned" : "None",
            hint: project.responsible_officer_name ?? "Not assigned",
          },
        ]}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="line" className="mb-3 gap-2 p-0">
          <TabsTrigger value="overview" className={tabTriggerClass}>
            Overview
          </TabsTrigger>
          <TabsTrigger value="activities" className={tabTriggerClass}>
            Activities
          </TabsTrigger>
          {can("dpr.view") && (
            <TabsTrigger value="daily" className={tabTriggerClass}>
              Daily Progress
            </TabsTrigger>
          )}
          {can("weekly.view") && (
            <TabsTrigger value="weekly" className={tabTriggerClass}>
              Weekly Reports
            </TabsTrigger>
          )}
          {can("audit.view") && (
            <TabsTrigger value="history" className={tabTriggerClass}>
              Activity History
            </TabsTrigger>
          )}
        </TabsList>

        {/* ------------------------------ Overview ------------------------------ */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel title="Activity-wise physical progress" description="Opening balance + reported progress = cumulative" flush>
              <TableShell className="border-0" maxHeight="420px">
                <DataTable
                  headers={["Activity", "Unit", "Total scope", "Opening", "Cumulative", "Remaining", "Completion", "Target"]}
                  minWidth={900}
                >
                  {activities.length === 0 ? (
                    <tr>
                      <td colSpan={8}>
                        <EmptyState
                          title="No activities yet"
                          description="Add measurable work activities to begin tracking physical progress."
                          action={can("activities.create") &&
                            <Button
                              type="button"
                              onClick={() => setActivityDialog({ open: true, activity: null })}
                            >
                              Add Activity
                            </Button>
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    activities.map((activity) => (
                      <tr key={activity.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                        <td className="px-3 py-2.5 pl-4">
                          <div className="font-medium">{activity.activity_name}</div>
                          <div className="text-[11.5px] text-muted-foreground">
                            {activity.activity_code}
                            {activity.overdue ? (
                              <span className="ml-1.5 font-medium text-[#b42318]">· overdue</span>
                            ) : null}
                          </div>
                        </td>
                        <TextCell className="text-muted-foreground">{activity.unit_symbol}</TextCell>
                        <NumericCell>{formatNumber(activity.total_quantity)}</NumericCell>
                        <NumericCell className="text-muted-foreground">
                          {formatNumber(activity.opening_completed)}
                        </NumericCell>
                        <NumericCell className="font-medium">
                          {formatNumber(activity.cumulative_completed)}
                        </NumericCell>
                        <NumericCell className={activity.remaining_quantity < 0 ? "text-[#b42318]" : ""}>
                          {formatNumber(activity.remaining_quantity)}
                        </NumericCell>
                        <td className="w-32 px-3 py-2.5">
                          <ProgressBar value={activity.completion_percent} showLabel overdue={activity.overdue} onHold={activity.status === "on_hold"} />
                        </td>
                        <TextCell className="num text-muted-foreground">
                          {formatDate(activity.target_date)}
                        </TextCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <div className="space-y-4">
              <Panel title="Project information">
                <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 text-[12.5px] sm:grid-cols-2 xl:grid-cols-1">
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Division</dt>
                    <dd className="text-right font-medium">
                      {can("dashboard.view_division") && project.division_code !== "ECR-HQ" ? <Link href={`/portal/divisions/${project.division}`} className="text-primary hover:underline">
                        {project.division_name}
                      </Link> : project.division_name}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Category</dt>
                    <dd className="text-right font-medium">{project.category_label}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Responsible officer</dt>
                    <dd className="text-right font-medium">{project.responsible_officer_name ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Contractor / agency</dt>
                    <dd className="text-right font-medium">{project.contractor_name ?? "Not assigned"}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Start date</dt>
                    <dd className="text-right font-medium num">{formatDate(project.start_date)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Target date</dt>
                    <dd className="flex items-center justify-end gap-1.5 text-right font-medium num">
                      {formatDate(project.target_date)}
                      {project.is_overdue && targetDays !== null ? (
                        <DelayBadge days={-targetDays} />
                      ) : null}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Current progress</dt>
                    <dd className="w-40 shrink-0">
                      <ProgressBar value={data.indicative_progress} showLabel overdue={project.is_overdue} onHold={project.status === "on_hold"} />
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Priority</dt>
                    <dd className="text-right font-medium">{project.priority_label}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Section / location</dt>
                    <dd className="text-right font-medium">{project.section_name || "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                    <dt className="text-muted-foreground">Railway site supervisor</dt>
                    <dd className="text-right font-medium">{project.railway_site_supervisor || "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Agency site supervisor</dt>
                    <dd className="text-right font-medium">{project.agency_site_supervisor || "—"}</dd>
                  </div>
                </dl>
                {project.description ? (
                  <p className="mt-3 border-t border-border pt-2.5 text-[12px] leading-5 text-muted-foreground">
                    {project.description}
                  </p>
                ) : null}
                {project.remarks ? (
                  <p className="mt-2 text-[12px] leading-5 text-muted-foreground">
                    <span className="font-medium text-foreground">Remarks: </span>
                    {project.remarks}
                  </p>
                ) : null}
              </Panel>

              {can("manpower.view") && <Panel title="Manpower reported" description="Activity-level deployments">
                <p className="text-[21px] font-semibold num">
                  {formatNumber(data.manpower.total_activity_deployments)}
                </p>
                <p className="text-[11.5px] text-muted-foreground">
                  over {data.manpower.days_covered} reporting days
                </p>
                <p className="mt-2 text-[11px] leading-4 text-muted-foreground">{data.manpower.note}</p>
              </Panel>}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel title="Recent daily progress" flush>
              <TableShell className="border-0" maxHeight="280px">
                <DataTable headers={["Date", "Status", "Entries"]}>
                  {data.recent_reports.length === 0 ? (
                    <tr>
                      <td colSpan={3}>
                        <EmptyState title="No reports yet" description="Record the first daily progress entry." />
                      </td>
                    </tr>
                  ) : (
                    data.recent_reports.map((report) => (
                      <tr key={report.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                        <TextCell className="num">{formatDate(report.reporting_date)}</TextCell>
                        <TextCell>
                          <StatusBadge status={report.status} label={report.status_label} />
                        </TextCell>
                        <NumericCell>{report.entry_count}</NumericCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <Panel title="Upcoming activity targets" flush>
              <TableShell className="border-0" maxHeight="280px">
                <DataTable headers={["Activity", "Target", "In", "Completion"]}>
                  {data.upcoming_activities.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <EmptyState title="No upcoming activity targets" />
                      </td>
                    </tr>
                  ) : (
                    data.upcoming_activities.map((row) => (
                      <tr key={row.activity_id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                        <td className="px-3 py-2.5 pl-4 text-[12.5px]">{row.activity_name}</td>
                        <TextCell className="num">{formatDate(row.target_date)}</TextCell>
                        <TextCell>
                          <DelayBadge days={-(row.days_remaining ?? 0)} />
                        </TextCell>
                        <TextCell className="num text-muted-foreground">
                          {row.completion_percent === null ? "—" : formatPercent(row.completion_percent)}
                        </TextCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>

            <Panel title="Delayed activities" flush>
              <TableShell className="border-0" maxHeight="280px">
                <DataTable headers={["Activity", "Target", "Remaining"]}>
                  {data.delayed_activities.length === 0 ? (
                    <tr>
                      <td colSpan={3}>
                        <EmptyState title="No delayed activities" description="All activity targets are still ahead." />
                      </td>
                    </tr>
                  ) : (
                    data.delayed_activities.map((row) => (
                      <tr key={row.activity_id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                        <td className="px-3 py-2.5 pl-4 text-[12.5px]">{row.activity_name}</td>
                        <TextCell className="num">{formatDate(row.target_date)}</TextCell>
                        <TextCell className="num text-[#b42318]">
                          {formatNumber(row.remaining_quantity)} {row.unit}
                        </TextCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </TableShell>
            </Panel>
          </div>
        </TabsContent>

        {/* ----------------------------- Activities ----------------------------- */}
        <TabsContent value="activities" className="space-y-4">
          <Panel
            title="Project activities"
            description="Measured work items with units, scope and opening balances"
            actions={can("activities.create") &&
              <Button type="button" onClick={() => setActivityDialog({ open: true, activity: null })}>
                <Plus className="size-3.5" />
                Add Activity
              </Button>
            }
            flush
          >
            <TableShell className="border-0">
              <DataTable
                headers={[
                  "Code",
                  "Activity",
                  "Unit",
                  "Total scope",
                  "Opening",
                  "Cumulative",
                  "Remaining",
                  "Completion",
                  "Target",
                  "Status",
                  "",
                ]}
                minWidth={1150}
              >
                {activities.length === 0 ? (
                  <tr>
                    <td colSpan={11}>
                      <EmptyState title="No activities defined" description="Add activities to start recording daily progress." />
                    </td>
                  </tr>
                ) : (
                  activities.map((activity) => (
                    <tr key={activity.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                      <TextCell className="text-muted-foreground">{activity.activity_code}</TextCell>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{activity.activity_name}</div>
                        {activity.description ? (
                          <div className="max-w-72 truncate text-[11.5px] text-muted-foreground">
                            {activity.description}
                          </div>
                        ) : null}
                      </td>
                      <TextCell className="text-muted-foreground">{activity.unit_symbol}</TextCell>
                      <NumericCell>{formatNumber(activity.total_quantity)}</NumericCell>
                      <NumericCell className="text-muted-foreground">
                        {formatNumber(activity.opening_completed)}
                      </NumericCell>
                      <NumericCell className="font-medium">{formatNumber(activity.cumulative_completed)}</NumericCell>
                      <NumericCell className={activity.remaining_quantity < 0 ? "text-[#b42318]" : ""}>
                        {formatNumber(activity.remaining_quantity)}
                      </NumericCell>
                      <td className="w-32 px-3 py-2.5">
                        <ProgressBar value={activity.completion_percent} showLabel overdue={activity.overdue} onHold={activity.status === "on_hold"} />
                      </td>
                      <TextCell className="num text-muted-foreground">{formatDate(activity.target_date)}</TextCell>
                      <TextCell>
                        <StatusBadge status={activity.status} />
                      </TextCell>
                      <td className="px-3 py-2.5 pr-4 text-right">
                        {can("activities.edit") && <button
                          type="button"
                          onClick={() => setActivityDialog({ open: true, activity })}
                          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                        >
                          <Pencil className="size-3" /> Edit
                        </button>}
                      </td>
                    </tr>
                  ))
                )}
              </DataTable>
            </TableShell>
          </Panel>
        </TabsContent>

        {/* --------------------------- Daily progress --------------------------- */}
        <TabsContent value="daily" className="space-y-4">
          <Panel
            title="Daily progress reports"
            description="One report per project per reporting date"
            actions={
              <>
                {can("dpr.create") && (
                  <Button
                    type="button"
                    onClick={() => router.push(`/portal/reports/daily/entry?project=${project.id}`)}
                  >
                    <ClipboardList className="size-3.5" />
                    Record Daily Progress
                  </Button>
                )}
                {can("excel_import.upload") && (
                  <Button type="button" variant="outline" onClick={() => router.push("/portal/reports/excel")}>
                    <FileSpreadsheet className="size-3.5" />
                    Upload Excel
                  </Button>
                )}
              </>
            }
            flush
          >
            <TableShell className="border-0">
              <DataTable headers={["Reporting date", "Status", "Entries", "Submitted by", "Updated", ""]}>
                {data.recent_reports.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        title="No daily reports for this project"
                        description="Use Record Daily Progress to create the first entry sheet."
                        action={can("dpr.create") &&
                          <Button
                            type="button"
                            onClick={() => router.push(`/portal/reports/daily/entry?project=${project.id}`)}
                          >
                            Record Daily Progress
                          </Button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  data.recent_reports.map((report) => (
                    <tr key={report.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                      <TextCell className="num">{formatDate(report.reporting_date)}</TextCell>
                      <TextCell>
                        <StatusBadge status={report.status} label={report.status_label} />
                      </TextCell>
                      <NumericCell>{report.entry_count}</NumericCell>
                      <TextCell className="text-muted-foreground">{report.submitted_by ?? "—"}</TextCell>
                      <TextCell className="text-muted-foreground">{formatDateTime(report.updated_at)}</TextCell>
                      <td className="px-3 py-2.5 pr-4 text-right">
                        <Link
                          href={`/portal/reports/daily/entry?project=${project.id}&date=${report.reporting_date}`}
                          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                        >
                          Open <ArrowRight className="size-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </DataTable>
            </TableShell>
          </Panel>
        </TabsContent>

        {/* ---------------------------- Weekly reports --------------------------- */}
        <TabsContent value="weekly" className="space-y-4">
          <Panel
            title="Weekly progress reports"
            description="Consolidated from daily entries for any reporting period"
            actions={
              <Button
                type="button"
                onClick={() => router.push(`/portal/reports/weekly?project=${project.id}`)}
              >
                <CalendarRange className="size-3.5" />
                Generate Weekly Report
              </Button>
            }
          >
            <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-muted-foreground">
              <span>
                Weekly reports show opening quantity for the period, daily columns for each date,
                period totals, cumulative quantity, remaining work and completion percentage.
              </span>
              <Link
                href={`/portal/reports/weekly?project=${project.id}`}
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                Open weekly report generator <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </Panel>
        </TabsContent>

        {/* ------------------------------ History ------------------------------- */}
        <TabsContent value="history" className="space-y-4">
          <Panel title="Activity history" description="Recent changes to this project, its activities and reports" flush>
            <TableShell className="border-0" maxHeight="480px">
              <DataTable headers={["When", "Action", "Summary", "By"]}>
                {data.history.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState title="No history recorded yet" />
                    </td>
                  </tr>
                ) : (
                  data.history.map((entry) => (
                    <tr key={entry.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                      <TextCell className="num text-muted-foreground">{formatDateTime(entry.created_at)}</TextCell>
                      <TextCell>
                        <span className="rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[11.5px]">
                          {entry.action}
                        </span>
                      </TextCell>
                      <TextCell>{entry.summary}</TextCell>
                      <TextCell className="text-muted-foreground">{entry.actor}</TextCell>
                    </tr>
                  ))
                )}
              </DataTable>
            </TableShell>
          </Panel>
        </TabsContent>
      </Tabs>

      {/* Edit project dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit Project</DialogTitle>
            <DialogDescription>{project.project_code} — update project details.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-y-auto pr-1">
            <ProjectForm
              initialValues={projectToFormValues(project)}
              divisions={
                options
                  ? [{ value: String(project.division), label: project.division_name }]
                  : []
              }
              categories={options?.project_categories ?? []}
              statuses={options?.project_statuses ?? []}
              priorities={options?.project_priorities ?? []}
              onSubmit={async (values) => {
                await updateMutation.mutateAsync(values);
              }}
              submitting={updateMutation.isPending}
              error={editError}
            />
          </div>
        </DialogContent>
      </Dialog>

      <ActivityDialog
        open={activityDialog.open}
        onOpenChange={(open) => setActivityDialog({ open, activity: open ? activityDialog.activity : null })}
        projectId={projectId}
        activity={activityDialog.activity}
        options={options}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ["project-dashboard", projectId] });
        }}
      />
    </div>
  );
}
