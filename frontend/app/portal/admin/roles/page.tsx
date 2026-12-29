"use client";

import Link from "next/link";
import { useRoles } from "@/lib/administration";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";

const MODULE_LABELS: Record<string, string> = { dpr: "DPR", hq: "HQ", ecr: "ECR" };

function sentenceCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function RolesPage() {
  const {data, error} = useRoles();
  return <>
    <PageHeader title="Roles and permissions" subtitle="Provisional authority matrix. Each grant is limited to its assigned scope." />
    {error && <p className="mb-4 rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3.5 py-2.5 text-[12.5px] text-[#b42318]" role="alert">{error.message}</p>}
    {data?.roles.map(role => {
      const modules = Array.from(new Set(role.permissions.map(code => code.split(".")[0])));
      return <Panel key={role.code} title={role.name} className="mb-4" description={role.description}
        actions={<Link className="text-[13px] font-medium text-primary hover:underline" href={`/portal/admin/users?role=${role.code}`}>{role.employees} assigned · Manage</Link>}>
        <p className="mb-3 text-[13px] text-muted-foreground">Available scopes: {role.scopes.join(", ")}</p>
        <TableShell><DataTable headers={["Module", "Granted actions"]}>
          {modules.map(module => <tr key={module} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
            <TextCell className="font-medium">{MODULE_LABELS[module] ?? sentenceCase(module)}</TextCell>
            <TextCell>{role.permissions.filter(code => code.startsWith(module + ".")).map(code => sentenceCase(code.split(".")[1].replaceAll("_", " "))).join(" · ")}</TextCell>
          </tr>)}
        </DataTable></TableShell>
      </Panel>;
    })}
  </>;
}
