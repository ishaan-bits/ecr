"use client";
import { useAuth } from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ArrowRight } from "lucide-react";
import { cn } from "cn";
import { api } from "@/lib/api/client";
import type { HierarchyNode } from "@/lib/api/types";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { Button } from "@/components/ui/button";

const UNIT_TONE: Record<string, string> = {
  zone: "border-[#cfdff0] bg-[#eff6fc] text-[#245f93]",
  headquarters: "border-[#cfdff0] bg-[#eff6fc] text-[#245f93]",
  division: "border-[#c9e7d5] bg-[#edf8f1] text-[#18794e]",
  construction: "border-[#f0e0b8] bg-[#fff7e6] text-[#996515]",
  project_unit: "border-[#e1e6ec] bg-[#f1f4f7] text-[#526174]",
  section: "border-[#e1e6ec] bg-[#f1f4f7] text-[#526174]",
  site: "border-[#e1e6ec] bg-transparent text-[#68778a]",
};

function EmployeeLine({
  employee,
}: {
  employee: HierarchyNode["employees"][number];
}) {
  return (
    <li className="rounded-md border border-border bg-secondary px-2.5 py-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12.5px] font-medium text-foreground">{employee.display_name}</span>
        {employee.designation_abbreviation ? (
          <span className="rounded-md border border-border bg-white px-1.5 py-px text-[11px] text-muted-foreground">
            {employee.designation_abbreviation}
          </span>
        ) : null}
      </div>
      {employee.designation_name ? (
        <div className="text-[11.5px] text-muted-foreground">{employee.designation_name}</div>
      ) : null}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-muted-foreground">
        {employee.admin_manager_name ? (
          <span>
            Administrative reporting: <span className="text-foreground">{employee.admin_manager_name}</span>
          </span>
        ) : null}
        {employee.functional_manager_name ? (
          <span>
            Functional / technical reporting: <span className="text-foreground">{employee.functional_manager_name}</span>
          </span>
        ) : null}
      </div>
    </li>
  );
}

function TreeNode({
  node,
  depth,
  defaultOpen,
}: {
  node: HierarchyNode;
  depth: number;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const hasChildren = node.children.length > 0;
  const isDivision = node.unit_type === "division";
  const {can} = useAuth();
  const isHeadquarters = node.unit_type === "headquarters";

  return (
    <li className="relative">
      <div className="flex items-start gap-2 rounded-md border border-border bg-card px-3 py-2.5 transition-colors duration-150 hover:bg-[#f8fafc]">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`}
            className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-border bg-white text-muted-foreground transition-colors duration-150 hover:bg-muted"
          >
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
        ) : (
          <span className="mt-0.5 size-5 shrink-0" aria-hidden />
        )}

        <span
          className={cn(
            "mt-0.5 flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
            UNIT_TONE[node.unit_type] ?? "border-[#e1e6ec] bg-[#f1f4f7] text-[#526174]",
          )}
        >
          {node.code}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[13.5px] font-semibold text-foreground">{node.name}</span>
            <span className="text-[11.5px] text-muted-foreground">{node.unit_type_label}</span>
            {isDivision && can("dashboard.view_division") ? (
              <Link
                href={`/portal/divisions/${node.id}`}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-primary hover:underline"
              >
                View division dashboard <ArrowRight className="size-3" />
              </Link>
            ) : null}
            {isHeadquarters && can("dashboard.view_zone") ? (
              <Link
                href="/portal/dashboard"
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-primary hover:underline"
              >
                View headquarters dashboard <ArrowRight className="size-3" />
              </Link>
            ) : null}
          </div>
          {node.description ? (
            <p className="mt-0.5 text-[11.5px] leading-4 text-muted-foreground">{node.description}</p>
          ) : null}

          {node.employees.length > 0 ? (
            <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
              {node.employees.map((employee) => (
                <EmployeeLine key={employee.id} employee={employee} />
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {hasChildren && open ? (
        <ul className="ml-4 mt-2 space-y-2 border-l border-border pl-4 sm:ml-6">
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} depth={depth + 1} defaultOpen={depth < 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default function OrganisationPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["hierarchy"],
    queryFn: () => api.get<{ roots: HierarchyNode[] }>("/organisation/hierarchy/"),
  });

  const [showInactiveNote] = React.useState(false);

  return (
    <div>
      <PageHeader
        title="Organisational structure"
        subtitle="Generated from configured organisational units, designations and reporting relationships"
        actions={
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Refresh
          </Button>
        }
      />

      <div className="mb-4 rounded-md border border-[#cfdff0] bg-[#eff6fc] px-4 py-3 text-[12.5px] leading-5 text-[#526174]">
        <strong className="font-semibold text-foreground">Provisional representation.</strong> The hierarchy below
        is a functional demonstration of the broad administrative structure. It is not an
        officially verified officer-by-officer organisation chart: exact sanctioned posts, work
        allocations and reporting relationships at ECR are yet to be confirmed internally.
        Administrative and technical reporting lines are shown separately where configured.
      </div>

      <Panel
        title="Zonal hierarchy"
        description="Expand or collapse branches; officers are shown with their designations"
      >
        {isLoading ? (
          <div className="space-y-3">
            <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
            <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
            <div className="h-20 animate-pulse rounded bg-[#eef1f4]" />
          </div>
        ) : isError ? (
          <EmptyState
            title="Could not load the hierarchy"
            description={(error as Error)?.message}
            action={
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        ) : !data || data.roots.length === 0 ? (
          <EmptyState title="No organisational units found" description="Run the demonstration seed command to populate units and designations." />
        ) : (
          <ul className="space-y-2">
            {data.roots.map((root) => (
              <TreeNode key={root.id} node={root} depth={0} defaultOpen />
            ))}
          </ul>
        )}
        {showInactiveNote ? null : null}
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Unit types">
          <ul className="space-y-1.5 text-[12.5px] text-muted-foreground">
            <li><span className="mr-2 inline-block size-2 rounded-sm border border-[#cfdff0] bg-[#eff6fc]" />Zone — the zonal organisation</li>
            <li><span className="mr-2 inline-block size-2 rounded-sm border border-[#cfdff0] bg-[#eff6fc]" />Headquarters — zonal S&amp;T HQ at Hajipur</li>
            <li><span className="mr-2 inline-block size-2 rounded-sm border border-[#c9e7d5] bg-[#edf8f1]" />Division — one of the five divisions</li>
            <li><span className="mr-2 inline-block size-2 rounded-sm border border-[#f0e0b8] bg-[#fff7e6]" />Construction organisation</li>
            <li><span className="mr-2 inline-block size-2 rounded-sm border border-[#e1e6ec] bg-[#f1f4f7]" />Project unit / Section / Site</li>
          </ul>
        </Panel>
        <Panel title="Application roles">
          <p className="mb-2 text-[12.5px] text-muted-foreground">
            Software roles control what a user can do in the system. They are separate from
            official railway designations.
          </p>
          <ul className="space-y-1 text-[12.5px]">
            <li className="flex justify-between gap-2"><span>Headquarters Executive</span><span className="text-muted-foreground">Zone-wide view</span></li>
            <li className="flex justify-between gap-2"><span>Headquarters Officer</span><span className="text-muted-foreground">All divisions</span></li>
            <li className="flex justify-between gap-2"><span>Divisional Officer</span><span className="text-muted-foreground">Own division</span></li>
            <li className="flex justify-between gap-2"><span>Project Officer</span><span className="text-muted-foreground">Assigned projects</span></li>
            <li className="flex justify-between gap-2"><span>Field Engineer</span><span className="text-muted-foreground">Daily reporting</span></li>
            <li className="flex justify-between gap-2"><span>Read-only Viewer</span><span className="text-muted-foreground">No edits</span></li>
          </ul>
        </Panel>
        <Panel title="What is configurable">
          <ul className="list-inside list-disc space-y-1.5 text-[12.5px] text-muted-foreground">
            <li>Organisational units and their parent relationships</li>
            <li>Designations with descriptions and levels</li>
            <li>Administrative and functional reporting managers per employee</li>
            <li>Application roles held by each employee profile</li>
            <li>Project categories, statuses and units of measurement</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
