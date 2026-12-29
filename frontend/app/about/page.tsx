"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight, Network, ClipboardList, BarChart3, CalendarClock, Table2, Building2 } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { DivisionRow } from "@/lib/api/types";
import { ProgressBar } from "@/components/shared/MetricStrip";
import { buttonVariants } from "@/components/ui/button";

const DIVISIONS = [
  { code: "DNR", name: "Danapur Division" },
  { code: "DHN", name: "Dhanbad Division" },
  { code: "SEE", name: "Sonpur Division" },
  { code: "SPJ", name: "Samastipur Division" },
  { code: "DDU", name: "P. Deen Dayal Upadhyaya Division" },
];

const CAPABILITIES = [
  {
    icon: BarChart3,
    title: "Project monitoring",
    text: "One portfolio view across all five divisions, with activity-wise physical progress.",
  },
  {
    icon: ClipboardList,
    title: "Daily progress reporting",
    text: "Spreadsheet-style entry at site level with opening balances and cumulative calculation.",
  },
  {
    icon: Table2,
    title: "Weekly report consolidation",
    text: "Generated from recorded daily entries and exported to Excel for existing workflows.",
  },
  {
    icon: Building2,
    title: "Division-wise visibility",
    text: "Each division sees its own projects; headquarters sees the consolidated picture.",
  },
  {
    icon: CalendarClock,
    title: "Deadline monitoring",
    text: "Overdue projects, overdue activities and upcoming targets derived from stored dates.",
  },
  {
    icon: Network,
    title: "Structured information flow",
    text: "Configurable organisational units, designations and reporting relationships.",
  },
];

function DivisionPreview() {
  const { data, isError, error, isLoading } = useQuery({
    queryKey: ["landing-divisions"],
    queryFn: () => api.get<{ divisions: DivisionRow[] }>("/divisions/"),
    retry: false,
  });

  const rows = data?.divisions.filter(row => row.unit_type === "division") ?? [];
  const needsSignIn = error instanceof ApiError && error.status === 401;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div>
          <p className="text-[13.5px] font-semibold">Division figures</p>
          <p className="text-[11.5px] text-muted-foreground">
            Live figures from the management portal
          </p>
        </div>
        <span className="inline-flex rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
          Preview
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-[#f8fafc]">
              <th className="border-b border-border px-4 py-2 text-left text-[12.5px] font-semibold text-[#495869]">
                Division
              </th>
              <th className="border-b border-border px-3 py-2 text-right text-[12.5px] font-semibold text-[#495869]">
                Projects
              </th>
              <th className="border-b border-border px-3 py-2 text-right text-[12.5px] font-semibold text-[#495869]">
                Active
              </th>
              <th className="border-b border-border px-3 py-2 text-right text-[12.5px] font-semibold text-[#495869]">
                Delayed
              </th>
              <th className="border-b border-border px-4 py-2 text-left text-[12.5px] font-semibold text-[#495869]">
                Indicative progress
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? Array.from({ length: 5 }).map((_, index) => (
                  <tr key={index} className="border-b border-[#eef1f4]">
                    <td colSpan={5} className="px-4 py-3">
                      <div className="h-3 w-full animate-pulse rounded bg-[#eef1f4]" />
                    </td>
                  </tr>
                ))
              : rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[#eef1f4] last:border-0 transition-colors duration-150 hover:bg-[#f8fafc]"
                  >
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-foreground">{row.name}</span>
                      <span className="ml-1.5 text-[11.5px] text-muted-foreground">{row.code}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right num">{row.total_projects}</td>
                    <td className="px-3 py-2.5 text-right num">{row.active_projects}</td>
                    <td className="px-3 py-2.5 text-right num">
                      {row.delayed_projects > 0 ? (
                        <span className="text-[#b42318]">{row.delayed_projects}</span>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                    <td className="w-40 px-4 py-2.5">
                      <ProgressBar value={row.indicative_progress} showLabel overdue={row.delayed_projects > 0} />
                    </td>
                  </tr>
                ))}
            {!isLoading && rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">
                  {needsSignIn
                    ? "Sign in with your credentials to see live figures."
                    : isError
                      ? "Backend not reachable — start the application server to see live figures."
                      : "No division records found."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[11.5px] text-muted-foreground">
        <span>Indicative progress = unweighted average of activity completion</span>
        <span className="num">{rows.length} divisions</span>
      </div>
    </div>
  );
}

function WorkflowDiagram() {
  const steps = [
    { label: "Field Personnel", detail: "Daily site entries" },
    { label: "Project and Section Officers", detail: "Verification and consolidation" },
    { label: "Divisional Officers", detail: "Divisional monitoring" },
    { label: "Zonal Headquarters", detail: "Zone-wide reporting" },
  ];
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13.5px] font-semibold">Proposed reporting workflow</h2>
        <span className="inline-flex rounded-md border border-[#f0e0b8] bg-[#fff7e6] px-1.5 py-0.5 text-[11px] font-medium text-[#996515]">
          Proposed — not yet confirmed
        </span>
      </div>
      <ol className="flex flex-col gap-0 lg:flex-row lg:items-stretch lg:gap-0">
        {steps.map((step, index) => (
          <li key={step.label} className="flex flex-1 items-stretch">
            <div className="flex w-full flex-col justify-center rounded-md border border-border bg-secondary px-3 py-2.5">
              <span className="text-[11.5px] font-medium text-[#495869]">
                Level {index + 1}
              </span>
              <span className="mt-0.5 text-[13px] font-medium leading-5 text-foreground">
                {step.label}
              </span>
              <span className="text-[11.5px] text-muted-foreground">{step.detail}</span>
            </div>
            {index < steps.length - 1 ? (
              <span
                className="hidden shrink-0 items-center px-1.5 text-[#8a97a4] lg:flex"
                aria-hidden
              >
                <ArrowRight className="size-4" />
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-dashed border-border pt-2.5 text-[11.5px] text-muted-foreground">
        Bottom-up reporting is demonstrated in this prototype. Instructions, approvals and
        escalations in the reverse direction are planned for later phases after the departmental
        workflow is confirmed.
      </p>
    </div>
  );
}

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/ecr-logo.svg"
              alt=""
              aria-hidden
              className="size-9 shrink-0 rounded-md"
            />
            <div className="min-w-0">
              <p className="truncate text-[14.5px] font-semibold leading-5 text-foreground">
                East Central Railway
              </p>
              <p className="truncate text-[12px] leading-4 text-muted-foreground">
                Signal and Telecommunication Department · Zonal Headquarters, Hajipur
              </p>
            </div>
          </div>
          <Link href="/login" className={`${buttonVariants({ variant: "default", size: "sm" })} shrink-0`}>
            Sign in
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </header>

      {/* Railway photography — free-license Unsplash imagery */}
      <div className="relative h-40 overflow-hidden border-b border-border lg:h-52">
        <img
          src="/images/train-sunset-web.jpg"
          alt=""
          aria-hidden
          className="h-full w-full object-cover object-[center_58%]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-nav/60 via-nav/15 to-transparent"
          aria-hidden
        />
        <div className="absolute inset-0 flex items-end">
          <div className="mx-auto w-full max-w-[1180px] px-5 pb-5">
            <p className="text-[13px] font-medium text-white/90 drop-shadow-sm">
              East Central Railway · Signal &amp; Telecommunication
            </p>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1180px] px-5 py-10">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div>
            <p className="mb-2 text-[12px] font-medium text-primary">
              Internal management system · Demonstration prototype
            </p>
            <h1 className="text-[27px] font-semibold leading-[1.25] tracking-[-0.015em] text-foreground">
              Integrated project monitoring and reporting portal
            </h1>
            <p className="mt-3 max-w-xl text-[14.5px] leading-6 text-muted-foreground">
              A centralized platform for monitoring project execution, physical progress,
              departmental reporting, and divisional operations across East Central Railway.
            </p>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link href="/login" className={buttonVariants({ variant: "default", size: "sm" })}>
                Sign in to the portal
                <ArrowRight className="size-4" />
              </Link>
            </div>

            <div className="mt-8">
              <h2 className="text-[12.5px] font-medium text-[#495869]">
                Zonal divisions
              </h2>
              <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                {DIVISIONS.map((division) => (
                  <li
                    key={division.code}
                    className="flex items-center gap-2.5 rounded-md border border-border bg-card px-3 py-2"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[#cfdff0] bg-[#eff6fc] text-[11px] font-semibold text-[#245f93]">
                      {division.code}
                    </span>
                    <span className="min-w-0 truncate text-[13px] text-foreground">
                      {division.name}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 rounded-md border border-[#f0e0b8] bg-[#fff7e6] px-4 py-3">
              <p className="text-[12.5px] leading-5 text-[#996515]">
                <strong className="font-semibold">Demonstration prototype.</strong> This is an
                internal proof of concept under exploration. It is not an officially commissioned
                or production-approved railway application, and the organisational hierarchy and
                reporting workflow shown here are provisional.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <DivisionPreview />
            <WorkflowDiagram />
          </div>
        </div>

        <section className="mt-12 border-t border-border pt-8">
          <h2 className="text-[15px] font-semibold">Core capabilities</h2>
          <div className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((capability) => {
              const Icon = capability.icon;
              return (
                <div key={capability.title} className="flex gap-2.5">
                  <Icon className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
                  <div className="min-w-0">
                    <h3 className="text-[13.5px] font-semibold leading-5">{capability.title}</h3>
                    <p className="mt-0.5 text-[12.5px] leading-5 text-muted-foreground">
                      {capability.text}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-1.5 px-5 py-6 text-[12.5px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-foreground">East Central Railway</p>
            <p>Signal and Telecommunication Department · Hajipur, Bihar</p>
          </div>
          <div className="text-right">
            <p>Internal Management System Prototype</p>
            <p>Demonstration Version 0.1</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
