"use client";

import * as React from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Option, Project } from "@/lib/api/types";
import { Field, TextInput, SelectControl } from "@/components/shared/Controls";
import { Button } from "@/components/ui/button";

const projectSchema = z
  .object({
    project_code: z
      .string()
      .min(3, "Project code must be at least 3 characters")
      .max(40, "Project code must be 40 characters or fewer"),
    project_name: z.string().min(3, "Project name is required").max(255),
    category: z.string().min(1, "Select a category"),
    division: z.coerce.number({ message: "Select a division" }).positive("Select a division"),
    description: z.string().optional(),
    section_name: z.string().optional(),
    contractor: z.coerce.number().optional().nullable(),
    railway_site_supervisor: z.string().optional(),
    agency_site_supervisor: z.string().optional(),
    start_date: z.string().optional(),
    target_date: z.string().optional(),
    status: z.string().min(1, "Select a status"),
    priority: z.string().min(1, "Select a priority"),
    remarks: z.string().optional(),
  })
  .refine(
    (value) => {
      if (!value.start_date || !value.target_date) return true;
      return value.target_date >= value.start_date;
    },
    { message: "Target completion date must be on or after the start date", path: ["target_date"] },
  );

export type ProjectFormValues = z.infer<typeof projectSchema>;

export function projectToFormValues(project: Project): ProjectFormValues {
  return {
    project_code: project.project_code,
    project_name: project.project_name,
    category: project.category,
    division: project.division,
    description: project.description ?? "",
    section_name: project.section_name ?? "",
    contractor: project.contractor,
    railway_site_supervisor: project.railway_site_supervisor ?? "",
    agency_site_supervisor: project.agency_site_supervisor ?? "",
    start_date: project.start_date ?? "",
    target_date: project.target_date ?? "",
    status: project.status,
    priority: project.priority,
    remarks: project.remarks ?? "",
  };
}

export function ProjectForm({
  initialValues,
  divisions,
  categories,
  statuses,
  priorities,
  onSubmit,
  submitting,
  error,
}: {
  initialValues?: ProjectFormValues;
  divisions: Option[];
  categories: Option[];
  statuses: Option[];
  priorities: Option[];
  onSubmit: (values: ProjectFormValues) => Promise<void>;
  submitting?: boolean;
  error?: string | null;
}) {
  const { data: contractorData } = useQuery({
    queryKey: ["contractors"],
    queryFn: () => api.get<{ results: { id: number; agency_name: string }[] }>("/contractors/", {
      query: { limit: 200 },
    }),
  });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema) as Resolver<ProjectFormValues>,
    defaultValues: initialValues ?? {
      project_code: "",
      project_name: "",
      category: "",
      division: undefined as unknown as number,
      description: "",
      section_name: "",
      contractor: null,
      railway_site_supervisor: "",
      agency_site_supervisor: "",
      start_date: "",
      target_date: "",
      status: "planned",
      priority: "medium",
      remarks: "",
    },
  });

  const contractorOptions = React.useMemo(
    () => [
      { value: "", label: "Not assigned" },
      ...(contractorData?.results ?? []).map((c) => ({ value: String(c.id), label: c.agency_name })),
    ],
    [contractorData],
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {error ? (
        <div className="rounded-[3px] border border-[#f0c9c4] bg-[#fbeae8] px-3 py-2 text-[12.5px] text-[#8f1d14]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Project code" htmlFor="project_code">
          <TextInput id="project_code" placeholder="e.g. ECR-SEE-ABS-001" {...register("project_code")} />
          {errors.project_code ? (
            <p className="text-[11.5px] text-[#b42318]">{errors.project_code.message}</p>
          ) : null}
        </Field>
        <Field label="Project name" htmlFor="project_name">
          <TextInput id="project_name" placeholder="Full project name" {...register("project_name")} />
          {errors.project_name ? (
            <p className="text-[11.5px] text-[#b42318]">{errors.project_name.message}</p>
          ) : null}
        </Field>
        <Field label="Division / unit" htmlFor="division">
          <select
            id="division"
            className="h-8 w-full rounded-[3px] border border-input bg-white px-2.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
            value={watch("division") ? String(watch("division")) : ""}
            onChange={(event) => setValue("division", Number(event.target.value), { shouldValidate: true })}
          >
            <option value="">Select a division…</option>
            {divisions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {errors.division ? (
            <p className="text-[11.5px] text-[#b42318]">{String(errors.division.message)}</p>
          ) : null}
        </Field>
        <Field label="Project category" htmlFor="category">
          <SelectControl
            id="category"
            value={watch("category")}
            onChange={(value) => setValue("category", value, { shouldValidate: true })}
            options={categories}
            placeholder="Select a category…"
          />
          {errors.category ? (
            <p className="text-[11.5px] text-[#b42318]">{errors.category.message}</p>
          ) : null}
        </Field>
        <Field label="Status" htmlFor="status">
          <SelectControl
            id="status"
            value={watch("status")}
            onChange={(value) => setValue("status", value, { shouldValidate: true })}
            options={statuses}
          />
        </Field>
        <Field label="Priority" htmlFor="priority">
          <SelectControl
            id="priority"
            value={watch("priority")}
            onChange={(value) => setValue("priority", value, { shouldValidate: true })}
            options={priorities}
          />
        </Field>
        <Field label="Start date" htmlFor="start_date">
          <TextInput id="start_date" type="date" {...register("start_date")} />
        </Field>
        <Field label="Target completion date" htmlFor="target_date">
          <TextInput id="target_date" type="date" {...register("target_date")} />
          {errors.target_date ? (
            <p className="text-[11.5px] text-[#b42318]">{errors.target_date.message}</p>
          ) : null}
        </Field>
        <Field label="Section / location" htmlFor="section_name">
          <TextInput id="section_name" placeholder="e.g. Sonpur – Hathidah Section" {...register("section_name")} />
        </Field>
        <Field label="Contractor / agency" htmlFor="contractor">
          <select
            id="contractor"
            className="h-8 w-full rounded-[3px] border border-input bg-white px-2.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
            value={watch("contractor") ? String(watch("contractor")) : ""}
            onChange={(event) =>
              setValue(
                "contractor",
                event.target.value ? Number(event.target.value) : null,
                { shouldValidate: true },
              )
            }
          >
            {contractorOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Railway site supervisor" htmlFor="railway_site_supervisor">
          <TextInput id="railway_site_supervisor" {...register("railway_site_supervisor")} />
        </Field>
        <Field label="Agency site supervisor" htmlFor="agency_site_supervisor">
          <TextInput id="agency_site_supervisor" {...register("agency_site_supervisor")} />
        </Field>
      </div>

      <Field label="Description" htmlFor="description">
        <textarea
          id="description"
          rows={3}
          className="w-full rounded-[3px] border border-input bg-white px-2.5 py-1.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
          {...register("description")}
        />
      </Field>
      <Field label="Remarks" htmlFor="remarks">
        <textarea
          id="remarks"
          rows={2}
          className="w-full rounded-[3px] border border-input bg-white px-2.5 py-1.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
          {...register("remarks")}
        />
      </Field>

      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving…" : initialValues ? "Save changes" : "Create project"}
        </Button>
      </div>
    </form>
  );
}
