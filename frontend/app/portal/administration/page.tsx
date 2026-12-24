"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, KeyRound, Settings, ShieldCheck, UserCog } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useAccountChoices } from "@/lib/administration";
import { MetricStrip } from "@/components/shared/MetricStrip";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { StatusBadge } from "@/components/shared/StatusBadge";

interface AdminCard {
  href: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  codes: string[];
}

const ADMIN_CARDS: AdminCard[] = [
  {
    href: "/portal/admin/users",
    title: "Employee Accounts",
    description:
      "Create employee accounts, assign roles and projects, reset passwords, activate or deactivate users, and review assignment history.",
    icon: <UserCog className="size-4 text-primary" strokeWidth={1.75} />,
    codes: ["users.view"],
  },
  {
    href: "/portal/admin/roles", title: "Roles and Permissions", codes: ["roles.view"],
    description: "Inspect granted actions, permitted scopes and employees for each role.",
    icon: <ShieldCheck className="size-4 text-primary" />,
  },
  {
    href: "/portal/monitoring/history", title: "Audit History", codes: ["audit.view"],
    description: "Review sign-ins, access changes and employee account events.",
    icon: <KeyRound className="size-4 text-primary" />,
  },
  {
    href: "/portal/admin/settings",
    title: "System Settings",
    description:
      "Reference data and system configuration: organisations, designations, categories, priorities and other master records.",
    icon: <Settings className="size-4 text-primary" strokeWidth={1.75} />,
    codes: ["settings.manage"],
  },
];

export default function AdministrationPage() {
  const { session, canAny } = useAuth();
  const {data} = useAccountChoices();
  const cards = ADMIN_CARDS.filter((card) => canAny(card.codes));
  const allowed = cards.length > 0;

  return (
    <div>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Management Portal", href: "/portal/dashboard" }, { label: "Administration" }]} />
        }
        title="Administration"
        subtitle="User management and system configuration for authorised administrators"
        actions={
          <span className="inline-flex items-center gap-1.5">
            <StatusBadge status={session?.role ?? "admin"} label={session?.role_label || "Administrator"} />
          </span>
        }
      />

      {data && <MetricStrip className="mb-4" items={[
        {label:"Without current assignment", value:data.unassigned},
        {label:"Password change required", value:data.temporary},
        {label:"Inactive accounts", value:data.inactive},
      ]}/>}
      {!allowed ? (
        <Panel>
          <EmptyState
            title="Administration access required"
            description="Your assignment does not include any administration permissions. Contact a system administrator if you need access."
            action={
              <Link
                href="/portal/dashboard"
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
              >
                Go to my dashboard <ArrowRight className="size-3.5" />
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {cards.map((card) => (
            <Link key={card.href} href={card.href} className="group">
              <Panel className="h-full transition-colors group-hover:border-primary/50">
                <div className="flex h-full flex-col gap-3">
                  <span className="flex size-9 items-center justify-center rounded-[3px] border border-border bg-[#f4f8fb]">
                    {card.icon}
                  </span>
                  <div>
                    <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
                      {card.title}
                      <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </h2>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                      {card.description}
                    </p>
                  </div>
                </div>
              </Panel>
            </Link>
          ))}

          <Panel className="sm:col-span-2" title="Your administration permissions" description="Effective permissions from your active assignment">
            <div className="flex flex-wrap gap-1.5">
              {(session?.permissions ?? [])
                .filter((code) => /^(users|roles|permissions|settings|organisation)\./.test(code))
                .map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1 rounded-[3px] border border-border bg-[#f7f9fb] px-2 py-0.5 text-[12px]"
                  >
                    <ShieldCheck className="size-3 text-primary" strokeWidth={1.75} />
                    {code}
                  </span>
                ))}
              {(session?.permissions ?? []).filter((code) =>
                /^(users|roles|permissions|settings|organisation)\./.test(code),
              ).length === 0 ? (
                <span className="text-[13px] text-muted-foreground">
                  No administration permissions are active on your assignment.
                </span>
              ) : null}
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-[#eef1f4] pt-3 text-[12.5px] text-muted-foreground">
              <KeyRound className="size-3.5" />
              Account security actions (reset password, deactivate) are performed from
              <Link href="/portal/admin/users" className="mx-1 font-medium text-primary hover:underline">
                Users and Roles
              </Link>
              .
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
