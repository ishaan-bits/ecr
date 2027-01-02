"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api/client";
import type { Employee } from "@/lib/administration";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";

export default function TeamPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["team-users"],
    queryFn: () => api.get<{ count: number; results: Employee[] }>("/users/"),
  });

  const rows = data?.results ?? [];
  const projectLinks = (row: Employee) =>
    (row.assignments ?? []).filter((assignment) => assignment.is_active && assignment.project);
  const showProjects = rows.some((row) => projectLinks(row).length > 0);
  const headers = ["Employee", "Designation", "Unit", "Status", "Last login", ...(showProjects ? ["Projects"] : [])];

  return (
    <div>
      <PageHeader title="My team" subtitle="Senior Section Engineers in your division" />
      <Panel title="Assigned engineers" flush>
        <TableShell>
          <DataTable headers={headers} minWidth={showProjects ? 900 : 780}>
            {isLoading ? (
              <LoadingRows columns={headers.length} />
            ) : isError ? (
              <tr>
                <td colSpan={headers.length}>
                  <EmptyState
                    title="Could not load your team"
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
                <td colSpan={headers.length}>
                  <EmptyState title="No engineers assigned yet" />
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const links = projectLinks(row);
                return (
                  <tr
                    key={row.id}
                    className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                  >
                    <TextCell>
                      <span className="font-medium text-foreground">{row.display_name}</span>
                      <div className="text-[11.5px] text-muted-foreground">{row.employee_code}</div>
                    </TextCell>
                    <TextCell className="text-muted-foreground">{row.designation_abbreviation || "—"}</TextCell>
                    <TextCell className="text-muted-foreground">{row.unit_name || "—"}</TextCell>
                    <TextCell>
                      <StatusBadge status={row.is_active ? "active" : "inactive"} />
                    </TextCell>
                    <TextCell className="num text-muted-foreground">{formatDateTime(row.last_login)}</TextCell>
                    {showProjects && (
                      <TextCell className="text-muted-foreground">
                        {links.length} project{links.length === 1 ? "" : "s"}
                      </TextCell>
                    )}
                  </tr>
                );
              })
            )}
          </DataTable>
        </TableShell>
      </Panel>
    </div>
  );
}
