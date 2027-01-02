"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

const CHANGE_PASSWORD_PATH = "/portal/profile/change-password";
const routes: Record<string, string[]> = {
  headquarters: ["dashboard.view_zone"], divisions: ["dashboard.view_division"],
  organisation: ["organisation.view"], projects: ["projects.view"], activities: ["activities.view"],
  contractors: ["contractors.view"], "reports/daily": ["dpr.view"], "reports/weekly": ["weekly.view"],
  "monitoring/history": ["audit.view"], "monitoring/manpower": ["manpower.view"],
  "monitoring/deadlines": ["projects.view"], "admin/users": ["users.view"],
  "admin/roles": ["roles.view"], "admin/settings": ["settings.manage"],
  administration: ["users.view", "settings.manage"], "my-workspace": ["dpr.view", "projects.view"],
  "reports/excel": ["excel_import.upload", "excel_import.view_own_history", "excel_import.view_scoped_history"],
  reports: ["dpr.view"], team: ["users.view"],
};

/**
 * Session guard for the authenticated portal.
 *
 * * anonymous visitors are redirected to the institutional sign-in page,
 * * accounts flagged ``must_change_password`` are forced through the
 *   password change screen before anything else,
 * * a rendered skeleton covers the initial session probe.
 */
export function PortalGuard({ children }: { children: React.ReactNode }) {
  const { session, loading, canAny } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const authenticated = Boolean(session?.authenticated);
  const mustChange = Boolean(session?.must_change_password);
  const path = pathname.replace(/^\/portal\/?/, "");
  const rule = Object.keys(routes).find((key) => path === key || path.startsWith(`${key}/`));
  const denied = !mustChange && (session?.default_destination === "/unauthorized" ||
    (rule ? !canAny(routes[rule]) : !["", "profile", "profile/change-password", "dashboard"].includes(path)));

  React.useEffect(() => {
    if (loading) return;
    if (!authenticated) {
      router.replace("/login");
      return;
    }
    if (mustChange && pathname !== CHANGE_PASSWORD_PATH) {
      router.replace(CHANGE_PASSWORD_PATH);
    }
    if (denied) router.replace("/unauthorized");
  }, [loading, authenticated, mustChange, pathname, router, denied]);

  if (loading || !authenticated || denied) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
          <p className="text-[13px] text-muted-foreground">Checking your session…</p>
        </div>
      </div>
    );
  }

  if (mustChange && pathname !== CHANGE_PASSWORD_PATH) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
          <p className="text-[13px] text-muted-foreground">Redirecting to password setup…</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
