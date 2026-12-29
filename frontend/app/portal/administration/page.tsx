"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, KeyRound, Settings, ShieldCheck, UserCog } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useAccountChoices } from "@/lib/administration";
import { MetricStrip } from "@/components/shared/MetricStrip";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { buttonVariants } from "@/components/ui/button";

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
    title: "Employee accounts",
    description:
      "Create employee accounts, assign roles and projects, reset passwords, activate or deactivate users, and review assignment history.",
    icon: <UserCog className="size-4 text-primary" strokeWidth={1.75} />,
    codes: ["users.view"],
  },
  {
    href: "/portal/admin/roles", title: "Roles and permissions", codes: ["roles.view"],
    description: "Inspect granted actions, permitted scopes and employees for each role.",
    icon: <ShieldCheck className="size-4 text-primary" />,
  },
  {
    href: "/portal/monitoring/history", title: "Audit history", codes: ["audit.view"],
    description: "Review sign-ins, access changes and employee account events.",
    icon: <KeyRound className="size-4 text-primary" />,
  },
  {
    href: "/portal/admin/settings",
    title: "System settings",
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
        title="Administration"
        subtitle="User management and system configuration for authorised administrators"
        actions={
          <StatusBadge status={session?.role ?? "admin"} label={session?.role_label || "Administrator"} />
        }
      />

      {data && <MetricStrip className="mb-4 xl:grid-cols-3" items={[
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
              <Link href="/portal/dashboard" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Go to my dashboard <ArrowRight className="size-3.5" />
              </Link>
            }
          />
        </Panel>
      ) : (
        <>
          <Panel
            className="mb-4"
            title="Administration tools"
            description="Open a tool to manage accounts, permissions and system configuration"
            flush
          >
            <ul>
              {cards.map((card) => (
                <li key={card.href}>
                  <Link
                    href={card.href}
                    className="flex items-start gap-3 border-b border-[#eef1f4] px-4 py-3 transition-colors duration-150 last:border-0 hover:bg-[#f8fafc]"
                  >
                    <span className="mt-0.5 shrink-0 text-primary" aria-hidden>
                      {card.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
                        {card.title}
                        <ArrowRight className="size-3.5 text-muted-foreground" />
                      </span>
                      <span className="mt-0.5 block text-[12.5px] leading-5 text-muted-foreground">
                        {card.description}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Your administration permissions" description="Effective permissions from your active assignment">
            <div className="flex flex-wrap gap-1.5">
              {(session?.permissions ?? [])
                .filter((code) => /^(users|roles|permissions|settings|organisation)\./.test(code))
                .map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-[12px] text-[#526174]"
                  >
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
            <div className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-[12.5px] text-muted-foreground">
              <KeyRound className="size-3.5" />
              Account security actions (reset password, deactivate) are performed from
              <Link href="/portal/admin/users" className="mx-1 font-medium text-primary hover:underline">
                Users and roles
              </Link>
              .
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
