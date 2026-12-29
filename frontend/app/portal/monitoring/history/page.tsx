"use client";
import {useAuth} from "@/lib/auth";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api/client";
import type { HistoryEntry } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { Button } from "@/components/ui/button";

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
        title="Audit history"
        subtitle="Recent events within your current authority"
        actions={
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Refresh
          </Button>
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
        <span className="ml-auto text-[12px] text-muted-foreground">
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
                      <Button variant="outline" size="sm" onClick={() => void refetch()}>
                        Try again
                      </Button>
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
                <tr
                  key={entry.id}
                  className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                >
                  <TextCell className="num whitespace-nowrap text-muted-foreground">
                    {formatDateTime(entry.created_at)}
                  </TextCell>
                  <td className="px-3 py-2.5">
                    <div className="text-[11.5px] text-muted-foreground">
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
                    <span className="inline-flex rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[11.5px] font-medium">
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
