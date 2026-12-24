"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { HardHat, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Contractor } from "@/lib/api/types";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell, NumericCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";

interface ContractorPage {
  count: number;
  results: Contractor[];
}

export default function ContractorsPage() {
  const [search, setSearch] = React.useState("");
  const [active, setActive] = React.useState("");

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["contractors-list", { search, active }],
    queryFn: () =>
      api.get<ContractorPage>("/contractors/", {
        query: { search: search || undefined, is_active: active || undefined, page: 1 },
      }),
  });

  const rows = data?.results ?? [];

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Contractors and Agencies" }]} />
        }
        title="Contractors and Agencies"
        subtitle="Executing agencies working on East Central Railway S&T projects"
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
        <div className="relative min-w-56 flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a97a4]" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search agency name…"
            aria-label="Search contractors"
            className="h-8 w-full rounded-[3px] border border-input bg-white pl-8 pr-2.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
          />
        </div>
        <SelectControl
          value={active}
          onChange={setActive}
          options={[
            { value: "1", label: "Active only" },
            { value: "0", label: "Inactive only" },
          ]}
          placeholder="All agencies"
          className="w-40"
          aria-label="Filter by active flag"
        />
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : `${data?.count ?? rows.length} agenc${(data?.count ?? rows.length) === 1 ? "y" : "ies"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell>
          <DataTable
            headers={["Agency", "Code", "Contact person", "Contact information", "Specialties", "Projects", "Status"]}
            minWidth={980}
          >
            {isLoading ? (
              <LoadingRows columns={7} rows={6} />
            ) : isError ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    title="Could not load contractors"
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
                <td colSpan={7}>
                  <EmptyState
                    title={search ? "No agencies match this search" : "No contractors yet"}
                    description={search ? "Try a different search term." : "Run the demonstration seed command to load demo agencies."}
                    action={
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                        <HardHat className="size-3.5" /> python manage.py seed_demo
                      </span>
                    }
                  />
                </td>
              </tr>
            ) : (
              rows.map((contractor) => (
                <tr key={contractor.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <td className="px-3 py-2.5 pl-4 font-medium">{contractor.agency_name}</td>
                  <TextCell className="text-muted-foreground">{contractor.agency_code}</TextCell>
                  <TextCell>{contractor.contact_person || "—"}</TextCell>
                  <TextCell className="text-muted-foreground">{contractor.contact_info || "—"}</TextCell>
                  <TextCell className="text-muted-foreground">{contractor.specialties || "—"}</TextCell>
                  <NumericCell>
                    <Link href={`/portal/projects?search=${encodeURIComponent(contractor.agency_name)}`} className="text-primary hover:underline">
                      {contractor.project_count ?? 0}
                    </Link>
                  </NumericCell>
                  <TextCell>
                    <StatusBadge status={contractor.is_active ? "active" : "inactive"} label={contractor.is_active ? "Active" : "Inactive"} />
                  </TextCell>
                </tr>
              ))
            )}
          </DataTable>
        </TableShell>
      </Panel>
    </div>
  );
}
