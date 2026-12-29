"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { useAccountChoices, useRoles, type Employee, type Choices, type Role } from "@/lib/administration";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Field, TextInput, Toolbar, EmptyState, LoadingRows, SearchInput, SelectControl } from "@/components/shared/Controls";
import { DataTable, TableShell, TextCell } from "@/components/shared/Table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";

const select =
  "h-10 w-full cursor-pointer rounded-md border border-border-strong bg-white px-3 text-[13.5px] text-foreground " +
  "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:cursor-not-allowed " +
  "disabled:bg-[#f4f6f8] disabled:text-muted-foreground";
type Mode = "create" | "edit" | "assign" | "reset" | "view";
type Editor = { mode: Mode; employee?: Employee };

function AccountPanel({ editor, choices, roles, close }: {
  editor: Editor; choices: Choices; roles: Role[]; close: () => void;
}) {
  const {employee: person} = editor;
  const {session, can} = useAuth();
  const client = useQueryClient();
  const [mode, setMode] = React.useState(editor.mode);
  const [posting, setPosting] = React.useState(String(person?.unit ?? ""));
  const [role, setRole] = React.useState("");
  const [scope, setScope] = React.useState("");
  const [section, setSection] = React.useState(String(person?.section ?? ""));
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const moving = mode === "edit" && (posting !== String(person?.unit) || section !== String(person?.section ?? ""));
  const assigning = mode === "create" || mode === "assign" || moving;
  const editable = person && person.id !== session?.user?.id && !person.protected;
  const title = {create: "Create employee account", edit: "Edit employee", assign: "Assign role or project", reset: "Reset password", view: "Employee details"}[mode];

  async function save(action: string, body: object) {
    if (busy) return;
    setBusy(true);
    setError("");
    const base = `/users/${person?.id}/`;
    try {
      if (!person) await api.post("/users/", body);
      else if (action === "edit") await api.patch(base, body);
      else await api.post(`${base}${action}/`, body);
      await client.invalidateQueries({queryKey: ["admin"]});
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the account.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const id = (name: string) => Number(values.get(name)) || null;
    if (mode === "reset") return void save("reset-password", {password: values.get("password")});
    const assignment = {role, scope_type: scope, unit: Number(scope === "section" ? section : posting),
      project: id("project"), start_date: values.get("start") || undefined, end_date: values.get("end") || null,
      replace: values.has("replace")};
    if ((moving || assignment.replace) && !window.confirm("End all prior assignments and replace access immediately?")) return;
    if (mode === "assign") return void save("assignments", assignment);
    void save(mode, {
      display_name: values.get("display_name"), employee_code: values.get("employee_code"),
      email: values.get("email"), designation: id("designation"), unit: Number(posting), section: Number(section) || null,
      admin_manager: id("admin_manager"), functional_manager: id("functional_manager"),
      assignment: assigning ? assignment : undefined,
      ...(!person && {username: values.get("username"), password: values.get("password"), is_active: values.has("active")}),
    });
  }

  return <Panel title={title} className="mb-4" actions={<Button variant="outline" disabled={busy} onClick={close}>Close</Button>}>
    {error && <p className="mb-3 rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3 py-2 text-[12.5px] text-[#b42318]" role="alert">{error}</p>}
    {person && <div className="mb-3">
      <p className="text-[13.5px] font-medium text-foreground">{person.display_name} · {person.employee_code} · {person.username} · {person.email || "No email"}</p>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">{person.designation_name} · {person.unit_name} · {person.section_name || "No section"} · Reports to: {person.admin_manager_name || "—"} / {person.functional_manager_name || "—"}</p>
    </div>}
    {mode === "view" && person ? <>
      {editable && <div className="mb-4 flex flex-wrap gap-2">
        {can("users.edit") && <Button onClick={() => setMode("edit")}>Edit employee</Button>}
        {can("roles.assign") && <Button variant="outline" onClick={() => setMode("assign")}>Assign role or project</Button>}
        {can("users.reset_password") && <Button variant="outline" onClick={() => setMode("reset")}>Reset password</Button>}
        {can("users.deactivate") && <Button variant="outline" disabled={busy} onClick={() => {
          const action = person.is_active ? "deactivate" : "activate";
          if (window.confirm(`Confirm ${action}: ${person.username}?`)) void save(action, {});
        }}>{person.is_active ? "Deactivate" : "Activate"}</Button>}
      </div>}
      <h3 className="mb-1 text-[12.5px] font-medium text-[#526174]">Assignment history</h3>
      {person.assignments.map(a => <div key={a.id} className="flex flex-wrap items-center gap-2 border-b border-[#eef1f4] py-2 text-[13px] last:border-0">
        <StatusBadge status={a.is_current ? "active" : "inactive"} label={a.is_current ? "Current" : a.is_active ? "Outside period" : "Closed"} />
        {a.role_label} · {a.scope_label} · {a.unit?.name} {a.project?.project_code} · {formatDate(a.start_date)} – {a.end_date ? formatDate(a.end_date) : "Open ended"}
        {editable && can("roles.assign") && a.is_active && <Button variant="destructive" size="xs" disabled={busy} className="ml-auto" onClick={() => {
          if (window.confirm("Revoke this assignment and end current sessions?")) void save("revoke", {assignment_id: a.id});
        }}>Revoke</Button>}
      </div>)}
    </> : <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {(mode === "create" || mode === "edit") && <>
        <Field label="Employee ID" htmlFor="emp-code"><TextInput id="emp-code" name="employee_code" required defaultValue={person?.employee_code} /></Field>
        <Field label="Full name" htmlFor="emp-name"><TextInput id="emp-name" name="display_name" required defaultValue={person?.display_name} /></Field>
        <Field label="Official email" htmlFor="emp-email"><TextInput id="emp-email" name="email" type="email" defaultValue={person?.email} /></Field>
        <Field label="Designation" htmlFor="designation"><select className={select} id="designation" name="designation" required defaultValue={person?.designation ?? ""}>
          <option value="">Choose designation</option>{choices.designations.map(d => <option value={d.id} key={d.id}>{d.name}</option>)}
        </select></Field>
        {(["admin_manager", "functional_manager"] as const).map(name => <Field key={name} label={name.replace("_", " ").replace(/^./, c => c.toUpperCase())} htmlFor={name}>
          <select className={select} id={name} name={name} defaultValue={person?.[name] ?? ""}><option value="">Unassigned</option>
            {choices.managers.filter(m => m.id !== person?.id).map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select></Field>)}
      </>}
      {mode !== "reset" && <>
        <Field label="Headquarters / division" htmlFor="posting"><select required className={select} id="posting" value={posting} onChange={e => {setPosting(e.target.value); setSection("");}}>
          <option value="">Choose posting</option>{choices.units.filter(u => ["headquarters", "division"].includes(u.unit_type)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select></Field>
        <Field label="Section" htmlFor="section"><select className={select} id="section" value={section} required={scope === "section"} onChange={e => setSection(e.target.value)}>
          <option value="">Unassigned</option>{choices.units.filter(u => u.unit_type === "section" && u.parent === Number(posting)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select></Field>
      </>}
      {assigning && <>
        <Field label="Application role" htmlFor="role"><select required id="role" className={select} value={role} onChange={e => {setRole(e.target.value); setScope("");}}>
          <option value="">Choose role</option>{roles.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
        </select></Field>
        <Field label="Data scope" htmlFor="scope"><select required id="scope" className={select} value={scope} onChange={e => setScope(e.target.value)}>
          <option value="">Choose scope</option>{roles.find(r => r.code === role)?.scopes.map(s => <option key={s}>{s}</option>)}
        </select></Field>
        {scope === "project" && <Field label="Authorized project" htmlFor="project"><select required id="project" name="project" className={select}>
          <option value="">Choose project</option>{choices.projects.filter(p => p.division === Number(posting)).map(p => <option key={p.id} value={p.id}>{p.project_code} — {p.project_name}</option>)}
        </select></Field>}
        <Field label="Effective date (default today)" htmlFor="start"><TextInput type="date" id="start" name="start" /></Field>
        <Field label="End date (optional)" htmlFor="end"><TextInput type="date" id="end" name="end" /></Field>
        {mode === "assign" && <label className="text-[13px]"><input type="checkbox" name="replace" /> Replace all existing assignments</label>}
      </>}
      {mode === "create" && <><Field label="Username" htmlFor="username"><TextInput id="username" name="username" required /></Field>
        <label className="self-center text-[13px]"><input type="checkbox" name="active" defaultChecked /> Active account</label></>}
      {(mode === "create" || mode === "reset") && <Field label="Temporary password" htmlFor="temporary" hint="At least 10 characters. Change required at next sign-in.">
        <TextInput id="temporary" name="password" type="password" minLength={10} required autoComplete="new-password" />
      </Field>}
      <div className="col-span-full"><Button type="submit" disabled={busy}>{busy ? "Saving…" : mode === "create" ? "Create account" : "Save changes"}</Button></div>
    </form>}
  </Panel>;
}

function Directory() {
  const params = useSearchParams();
  const { can } = useAuth();
  const choices = useAccountChoices();
  const roles = useRoles();
  const [filters, setFilters] = React.useState({search: "", unit: "", designation: "", role: params.get("role") ?? "", status: "", page: 1});
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const directory = useQuery({queryKey: ["admin", "directory", filters], queryFn: () => api.get<{count: number; results: Employee[]}>("/users/", {query: filters})});
  const error = choices.error ?? directory.error ?? roles.error;
  const update = (key: string, value: string) => setFilters({...filters, [key]: value, page: 1});
  const data = choices.data;
  const count = directory.data?.count ?? 0;
  return <>
    <PageHeader title="Employee accounts" subtitle="Manage postings, access and temporary passwords" actions={can("users.create") && !editor && <Button onClick={() => setEditor({mode:"create"})}>Create employee account</Button>} />
    {error && <p className="mb-4 rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3.5 py-2.5 text-[12.5px] text-[#b42318]" role="alert">{error.message}</p>}
    {editor && data && roles.data && <AccountPanel editor={editor} choices={data} roles={roles.data.roles} close={() => setEditor(null)} />}
    {!editor && <>
      <Toolbar>
        <SearchInput value={filters.search} onChange={v => update("search",v)} placeholder="Name, employee ID or username" className="w-60" />
        <SelectControl
          value={filters.unit}
          onChange={v => update("unit", v)}
          options={(data?.units ?? []).map(u => ({ value: String(u.id), label: u.name }))}
          placeholder="All postings"
          aria-label="Division filter"
          className="w-44"
        />
        <SelectControl
          value={filters.designation}
          onChange={v => update("designation", v)}
          options={(data?.designations ?? []).map(d => ({ value: String(d.id), label: d.name }))}
          placeholder="All designations"
          aria-label="Designation filter"
          className="w-44"
        />
        <SelectControl
          value={filters.role}
          onChange={v => update("role", v)}
          options={(roles.data?.roles ?? []).map(r => ({ value: r.code, label: r.name }))}
          placeholder="All roles"
          aria-label="Role filter"
          className="w-44"
        />
        <SelectControl
          value={filters.status}
          onChange={v => update("status", v)}
          options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
          placeholder="All statuses"
          aria-label="Status filter"
          className="w-36"
        />
      </Toolbar>
      <Panel flush>
        <TableShell>
          <DataTable headers={["Employee", "Designation", "Posting", "Active roles / scope", "Status", "Last login", "Actions"]} minWidth={940}>
            {directory.isLoading ? (
              <LoadingRows columns={7} />
            ) : !count ? (
              <tr><td colSpan={7}><EmptyState title="No matching employees" /></td></tr>
            ) : directory.data?.results.map(row => (
              <tr key={row.id} className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]">
                <TextCell>
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => setEditor({mode:"view", employee: row})}
                  >
                    {row.display_name}
                  </button>
                  <div className="text-[11.5px] text-muted-foreground">{row.employee_code} · {row.username}</div>
                </TextCell>
                <TextCell className="text-muted-foreground">{row.designation_abbreviation || "—"}</TextCell>
                <TextCell className="text-muted-foreground">{row.unit_name}</TextCell>
                <TextCell>
                  {row.is_active && row.assignments.some(a => a.is_current)
                    ? row.assignments.filter(a => a.is_current).map(a => <div key={a.id}>{a.role_label} · {a.project?.project_code || a.unit?.code || a.scope_label}</div>)
                    : "—"}
                </TextCell>
                <TextCell><StatusBadge status={row.is_active ? "active" : "inactive"} /></TextCell>
                <TextCell className="num text-muted-foreground">{formatDateTime(row.last_login)}</TextCell>
                <TextCell>
                  <Button variant="ghost" size="xs" onClick={() => setEditor({mode:"view", employee: row})}>
                    View / manage
                  </Button>
                </TextCell>
              </tr>
            ))}
          </DataTable>
        </TableShell>
      </Panel>
      <div className="mt-3 flex items-center justify-end gap-3 text-[13px] text-muted-foreground">{count} accounts · Page {filters.page}
        <Button variant="outline" size="sm" disabled={filters.page === 1} onClick={() => setFilters({...filters, page: filters.page-1})}>Previous</Button>
        <Button variant="outline" size="sm" disabled={filters.page*20 >= count} onClick={() => setFilters({...filters, page: filters.page+1})}>Next</Button>
      </div>
    </>}
  </>;
}

export default function AdminUsersPage() {
  return <React.Suspense><Directory /></React.Suspense>;
}
