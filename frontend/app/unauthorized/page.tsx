"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Panel } from "@/components/shared/Panel";

export default function UnauthorizedPage() {
  const { session, logout } = useAuth();
  const unassigned = session?.authenticated && session.default_destination === "/unauthorized";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Panel className="w-full max-w-lg">
        <div className="flex flex-col items-center gap-4 px-6 py-8 text-center">
          <span className="flex size-11 items-center justify-center rounded-full border border-[#f0c9c4] bg-[#fbeae8]">
            <ShieldAlert className="size-5 text-[#8f1d14]" strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="text-[17px] font-semibold text-foreground">
              {unassigned ? "No active organisational access assigned" : "You do not have access to this area"}
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
              {unassigned ? "Contact your system administrator to assign a role and jurisdiction to your employee account." : session?.authenticated ? (
                <>
                  Signed in as <span className="font-medium text-foreground">{session.user?.display_name}</span>
                  {session.role_label ? ` (${session.role_label})` : ""} — your current assignment does not
                  include this page. If you believe this is wrong, contact your divisional administrator.
                </>
              ) : (
                "Your session has ended. Sign in again to continue to the management portal."
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {!unassigned && session?.authenticated && <Link
              href="/portal/dashboard"
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3.5 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90"
            >
              Go to my dashboard <ArrowRight className="size-3.5" />
            </Link>}
            <Link
              href="/about"
              className="h-8 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
            >
              About the system
            </Link>
            {session?.authenticated ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
              >
                <LogOut className="size-3.5" /> Sign out
              </button>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
              >
                <LogOut className="size-3.5" /> Sign in
              </Link>
            )}
          </div>
        </div>
      </Panel>
    </main>
  );
}
