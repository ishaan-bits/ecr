"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Search, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { EmployeeProfile } from "@/lib/api/types";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/demo-accounts";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Toolbar, SelectControl, EmptyState, LoadingRows } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";

interface UserDirectory {
  results: EmployeeProfile[];
  roles: { value: string; label: string }[];
  demo_password_hint: string;
}

export default function AdminUsersPage() {
  const [search, setSearch] = React.useState("");
  const [role, setRole] = React.useState("");

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["users-directory"],
    queryFn: () => api.get<UserDirectory>("/users/"),
  });

  const rows = React.useMemo(() => {
    let list = data?.results ?? [];
    if (role) list = list.filter((row) => row.role === role);
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      list = list.filter(
        (row) =>
          row.display_name.toLowerCase().includes(needle) ||
          row.employee_code.toLowerCase().includes(needle) ||
          (row.username ?? "").toLowerCase().includes(needle) ||
          (row.unit_name ?? "").toLowerCase().includes(needle),
      );
    }
    return list;
  }, [data, role, search]);

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Users and Roles" }]} />
        }
        title="Users and Roles"
        subtitle="Demonstration user directory with role-based access across headquarters and divisions"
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

      <div className="mb-4 rounded-[4px] border border-[#eeddbb] bg-[#faf1e0] px-3.5 py-2.5 text-[12.5px] text-[#8a5610]">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck className="size-3.5" /> Demonstration accounts
        </span>
        <span className="ml-2">
          Sign in with any account below using password{" "}
          <code className="rounded-[3px] bg-white/70 px-1 py-0.5 font-mono text-[12px]">
            {data?.demo_password_hint ?? DEMO_PASSWORD}
          </code>
          , or use the role switcher in the top bar. Accounts are synthetic and exist only for this prototype.
        </span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {DEMO_ACCOUNTS.map((account) => (
            <span
              key={account.username}
              className="rounded-[3px] border border-[#eeddbb] bg-white px-2 py-0.5 text-[11.5px]"
            >
              <span className="font-mono font-medium">{account.username}</span>
              <span className="text-[#a08256]"> · {account.label} ({account.scope})</span>
            </span>
          ))}
        </div>
      </div>

      <Toolbar>
        <div className="relative min-w-56 flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a97a4]" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, code, username…"
            aria-label="Search users"
            className="h-8 w-full rounded-[3px] border border-input bg-white pl-8 pr-2.5 text-[13px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
          />
        </div>
        <SelectControl
          value={role}
          onChange={setRole}
          options={data?.roles ?? []}
          placeholder="All roles"
          className="w-56"
          aria-label="Filter by role"
        />
        <span className="mb-1.5 ml-auto text-[11.5px] text-muted-foreground">
          {isLoading ? "Loading…" : `${rows.length} user${rows.length === 1 ? "" : "s"}${isFetching ? " · updating" : ""}`}
        </span>
      </Toolbar>

      <Panel flush>
        <TableShell>
          <DataTable
            headers={["Employee", "Employee code", "Role", "Designation", "Unit", "Admin manager", "Functional manager", "Username"]}
            minWidth={1060}
          >
            {isLoading ? (
              <LoadingRows columns={8} rows={8} />
            ) : isError ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    title="Could not load the user directory"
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
                <td colSpan={8}>
                  <EmptyState title="No users match these filters" />
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 hover:bg-[#f7f9fb]">
                  <td className="px-3 py-2.5 pl-4 font-medium">{row.display_name}</td>
                  <TextCell className="text-muted-foreground">{row.employee_code}</TextCell>
                  <TextCell>
                    <StatusBadge status={row.role} label={row.role_label} />
                  </TextCell>
                  <TextCell className="text-muted-foreground">
                    {row.designation_name ?? row.designation ?? "—"}
                  </TextCell>
                  <TextCell className="text-muted-foreground">
                    {row.unit_name ?? "—"}
                    {row.unit_code ? ` (${row.unit_code})` : ""}
                  </TextCell>
                  <TextCell className="text-muted-foreground">{row.admin_manager_name ?? "—"}</TextCell>
                  <TextCell className="text-muted-foreground">{row.functional_manager_name ?? "—"}</TextCell>
                  <TextCell>
                    {row.username ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[12px]">
                        <KeyRound className="size-3 text-muted-foreground" />
                        {row.username}
                      </span>
                    ) : (
                      "—"
                    )}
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
