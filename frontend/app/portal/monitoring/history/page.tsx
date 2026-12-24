"use client";
import {useAuth} from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api/client";
import type { HistoryEntry } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";

interface HistoryPage {
  count: number;
  results: HistoryEntry[];
}

const ENTITY_TYPES = [
  { value: "", label: "All record types" },
  { value: "project", label: "Projects" },
  { value: "activity", label: "Activities" },
  { value: "daily_report", label: "Daily reports" },
];

export default function HistoryPage() {
  const {can} = useAuth();
  const [entityType, setEntityType] = React.useState("");
  const [limit, setLimit] = React.useState("100");

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["history", { entityType, limit }],
    queryFn: () =>
      api.get<HistoryPage>("/monitoring/history/", {
        query: { entity_type: entityType || undefined, limit },
      }),
  });

  const rows = data?.results ?? [];

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Activity History" }]} />
        }
        title="Audit History"
        subtitle="Recent events within your current authority"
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

      <Toolbar>
        <SelectControl
          value={entityType}
          onChange={setEntityType}
          options={can("users.view") ? [ENTITY_TYPES[0], {value:"auth", label:"Authentication"}, {value:"employee", label:"Employee accounts"}] : ENTITY_TYPES}
          className="w-48"
          aria-label="Filter by record type"
        />
        <SelectControl
          value={limit}
          onChange={setLimit}
          options={[
            { value: "50", label: "Latest 50 entries" },
            { value: "100", label: "Latest 100 entries" },
            { value: "200", label: "Latest 200 entries" },
          ]}
          className="w-44"
          aria-label="Number of entries"
        />
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : `${data?.count ?? rows.length} entr${(data?.count ?? rows.length) === 1 ? "y" : "ies"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell>
          <DataTable headers={["When", "Record", "Action", "Summary", "By"]} minWidth={900}>
            {isLoading ? (
              <LoadingRows columns={5} rows={10} />
            ) : isError ? (
              <tr>
                <td colSpan={5}>
                  <EmptyState
                    title="Could not load history"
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
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <EmptyState
                    title="No history entries"
                    description="Changes to projects, activities and reports will appear here."
                  />
                </td>
              </tr>
            ) : (
              rows.map((entry) => (
                <tr key={entry.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <TextCell className="num whitespace-nowrap text-muted-foreground">
                    {formatDateTime(entry.created_at)}
                  </TextCell>
                  <td className="px-3 py-2.5">
                    <div className="text-[11.5px] uppercase tracking-[0.03em] text-muted-foreground">
                      {entry.entity_type.replace(/_/g, " ")}
                    </div>
                    {entry.project_id ? (
                      <Link href={`/portal/projects/${entry.project_id}`} className="text-[12.5px] font-medium text-primary hover:underline">
                        {entry.project_code}
                      </Link>
                    ) : (
                      <span className="text-[12.5px] text-muted-foreground">—</span>
                    )}
                  </td>
                  <TextCell>
                    <span className="rounded-[3px] border border-border bg-[#f7f9fb] px-1.5 py-0.5 text-[11.5px] font-medium">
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
    </div>
  );
}
