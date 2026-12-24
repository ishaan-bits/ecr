"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { api } from "@/lib/api/client";
import type { SessionWorkspace } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { Panel } from "@/components/shared/Panel";
import { EmptyState } from "@/components/shared/Controls";

interface DashboardMe {
  workspace: SessionWorkspace | null;
  destination: string;
  division: { id: number; name: string; code: string } | null;
  assignment: {
    id: number;
    role: string;
    role_name: string;
    scope_type: string;
    unit: { id: number; name: string; code: string; unit_type: string } | null;
  } | null;
  permissions: string[];
}

/**
 * Route resolver: every user lands on the dashboard that matches their active
 * assignment (headquarters / division / personal workspace / administration).
 */
export default function DashboardResolverPage() {
  const router = useRouter();
  const { session } = useAuth();
  const [destination, setDestination] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api.get<DashboardMe>("/dashboard/me/");
        if (cancelled) return;
        setDestination(data.destination);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not resolve your dashboard.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  if (error) {
    return (
      <Panel>
        <EmptyState
          title="Could not resolve your dashboard"
          description={error}
          action={
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-8 rounded-[3px] bg-primary px-3 text-[12.5px] font-medium text-primary-foreground"
            >
              Try again
            </button>
          }
        />
      </Panel>
    );
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="text-[13px] text-muted-foreground">
          Opening {session?.workspace?.label ?? "your workspace"}…
        </p>
        {session?.default_destination ? (
          <Link
            href={session.default_destination}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
          >
            Continue to {session.workspace?.label ?? "dashboard"}{" "}
            <ArrowRight className="size-3.5" />
          </Link>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <LayoutGrid className="size-3.5" /> Preparing your dashboard…
          </span>
        )}
      </div>
    </div>
  );
}
