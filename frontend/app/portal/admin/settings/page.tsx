"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api/client";
import type { Option, SettingsOptions } from "@/lib/api/types";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import Link from "next/link";

interface HealthPayload {
  status: string;
  service: string;
  database: string;
  demo_mode: boolean;
}

function OptionChips({ title, options }: { title: string; options: Option[] }) {
  return (
    <div className="border-b border-border px-4 py-3 last:border-0">
      <div className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
        {title}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((option) => (
          <span
            key={option.value}
            className="inline-flex items-center gap-1.5 rounded-[3px] border border-border bg-[#f7f9fb] px-2 py-0.5 text-[12px]"
          >
            <span className="font-medium">{option.label}</span>
            <span className="font-mono text-[11px] text-muted-foreground">{option.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AdminSettingsPage() {
  const { data: options, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["options"],
    queryFn: () => api.get<SettingsOptions>("/settings/options/"),
    staleTime: 10 * 60 * 1000,
  });

  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<HealthPayload>("/health/"),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="h-16 animate-pulse rounded bg-[#eef1f4]" />
        <div className="h-72 animate-pulse rounded bg-[#eef1f4]" />
      </div>
    );
  }

  if (isError || !options) {
    return (
      <Panel>
        <EmptyState
          title="Could not load settings"
          description={(error as ApiError | Error)?.message}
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
      </Panel>
    );
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Settings" }]} />
        }
        title="Settings"
        subtitle="Demonstration configuration: controlled vocabularies, units of measure and system status"
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-[4px] border border-border bg-card px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">API status</div>
          <div className="mt-1 flex items-center gap-2 text-[21px] font-semibold">
            <span className={`size-2.5 rounded-full ${health?.status === "ok" ? "bg-[#237a57]" : "bg-[#a66a15]"}`} />
            {health?.status === "ok" ? "Healthy" : "Unknown"}
          </div>
          <div className="mt-0.5 text-[11.5px] text-muted-foreground">
            database: {health?.database ?? "—"} · {health?.service ?? ""}
          </div>
        </div>
        <div className="rounded-[4px] border border-border bg-card px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">Authentication</div>
          <div className="mt-1 text-[21px] font-semibold">Required</div>
          <div className="mt-0.5 text-[11.5px] text-muted-foreground">Employee sessions</div>
        </div>
        <div className="rounded-[4px] border border-border bg-card px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">Demo mode</div>
          <div className="mt-1 text-[21px] font-semibold">{options.demo_mode ? "On" : "Off"}</div>
          <div className="mt-0.5 text-[11.5px] text-muted-foreground">
            Demonstration metadata only
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Controlled vocabularies" description="Values used by filters, forms and status badges" flush>
          <div>
            <OptionChips title="Project categories" options={options.project_categories} />
            <OptionChips title="Project statuses" options={options.project_statuses} />
            <OptionChips title="Project priorities" options={options.project_priorities} />
            <OptionChips title="Activity statuses" options={options.activity_statuses} />
            <OptionChips title="Report statuses" options={options.report_statuses} />
            <OptionChips title="Organisation unit types" options={options.unit_types} />
            <OptionChips title="Roles" options={options.roles} />
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="Units of measure" description="Quantities are never summed across different units" flush>
            <TableShell className="border-0" maxHeight="320px">
              <DataTable headers={["Code", "Name", "Symbol"]}>
                {options.units_of_measure.map((unit) => (
                  <tr key={unit.id} className="border-b border-[#eef1f4] last:border-0">
                    <TextCell className="font-mono text-[12px]">{unit.code}</TextCell>
                    <TextCell>{unit.name}</TextCell>
                    <TextCell className="font-medium">{unit.symbol || "—"}</TextCell>
                  </tr>
                ))}
              </DataTable>
            </TableShell>
          </Panel>

          <Panel title="Environment">
            <dl className="space-y-2 text-[12.5px]">
              <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                <dt className="text-muted-foreground">Backend API</dt>
                <dd className="font-mono text-[12px]">http://127.0.0.1:8000/api/v1</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                <dt className="text-muted-foreground">Frontend</dt>
                <dd className="font-mono text-[12px]">http://localhost:3000</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-dashed border-border pb-1.5">
                <dt className="text-muted-foreground">Database</dt>
                <dd className="font-medium">SQLite (backend/db.sqlite3)</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Weekly export</dt>
                <dd className="font-medium">OpenPyExcel (.xlsx)</dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-border pt-2.5 text-[11.5px] leading-4 text-muted-foreground">
              Configuration values are demonstration defaults and can be extended in{" "}
              <code className="font-mono">apps/core/views.py</code> without changing the frontend
              structure. Changes require an explicit permission in the current assignment.
            </p>
          </Panel>

          <Panel title="Role capabilities">
            <Link className="text-sm text-primary hover:underline" href="/portal/admin/roles">View roles and permissions →</Link>
          </Panel>
        </div>
      </div>
    </div>
  );
}
