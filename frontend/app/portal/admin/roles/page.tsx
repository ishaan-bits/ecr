"use client";

import Link from "next/link";
import { useRoles } from "@/lib/administration";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";

export default function RolesPage() {
  const {data, error} = useRoles();
  return <>
    <PageHeader title="Roles and Permissions" subtitle="Provisional authority matrix. Each grant is limited to its assigned scope." />
    {error && <p role="alert">{error.message}</p>}
    {data?.roles.map(role => {
      const modules = Array.from(new Set(role.permissions.map(code => code.split(".")[0])));
      return <Panel key={role.code} title={role.name} className="mb-4" description={role.description}
        actions={<Link className="text-sm text-primary hover:underline" href={`/portal/admin/users?role=${role.code}`}>{role.employees} assigned · Manage</Link>}>
        <p className="mb-3 text-sm">Available scopes: {role.scopes.join(", ")}</p>
        <TableShell><DataTable headers={["Module", "Granted actions"]}>
          {modules.map(module => <tr key={module} className="border-b last:border-0">
            <TextCell className="font-medium capitalize">{module}</TextCell>
            <TextCell>{role.permissions.filter(code => code.startsWith(module + ".")).map(code => code.split(".")[1].replaceAll("_", " ")).join(" · ")}</TextCell>
          </tr>)}
        </DataTable></TableShell>
      </Panel>;
    })}
  </>;
}
