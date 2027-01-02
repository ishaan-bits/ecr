"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FilePlus2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserCog,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { useAuth } from "@/lib/auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Permission codes: visible when the session grants ANY of them. */
  anyOf?: string[];
  /** Exact-match active state (default also matches child paths). */
  exact?: boolean;
  /** Extra path prefixes that should highlight this item. */
  activePrefixes?: string[];
  /** Render a pending-count pill (Deputy CSTE review queue). */
  badge?: "review";
}

/**
 * Three-tier navigation: CSTE, Deputy CSTE and SSE each get a short,
 * role-appropriate list. Unknown/legacy roles fall back to Dashboard only.
 */
function navForRole(role: string | null | undefined): NavItem[] {
  if (role === "cste") {
    return [
      { href: "/portal/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/portal/divisions", label: "Divisions", icon: Building2, anyOf: ["dashboard.view_division"] },
      { href: "/portal/projects", label: "Projects", icon: FolderKanban, anyOf: ["projects.view"] },
      { href: "/portal/reports", label: "Reports", icon: ClipboardList, anyOf: ["dpr.view"], exact: true, activePrefixes: ["/portal/reports/daily", "/portal/reports/weekly"] },
      { href: "/portal/admin/users", label: "Employees", icon: UserCog, anyOf: ["users.view"] },
    ];
  }
  if (role === "deputy_cste") {
    return [
      { href: "/portal/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/portal/projects", label: "Projects", icon: FolderKanban, anyOf: ["projects.view"] },
      { href: "/portal/reports/review", label: "Review reports", icon: ClipboardCheck, anyOf: ["dpr.verify"], exact: true, badge: "review" },
      { href: "/portal/reports", label: "Reports", icon: CalendarRange, anyOf: ["dpr.view"], exact: true, activePrefixes: ["/portal/reports/daily", "/portal/reports/weekly"] },
      { href: "/portal/team", label: "My team", icon: Users, anyOf: ["users.view"] },
    ];
  }
  if (role === "sse") {
    return [
      { href: "/portal/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/portal/projects", label: "My projects", icon: FolderKanban, anyOf: ["projects.view"] },
      { href: "/portal/reports", label: "My reports", icon: ClipboardList, anyOf: ["dpr.view"], exact: true, activePrefixes: ["/portal/reports/daily", "/portal/reports/weekly"] },
    ];
  }
  return [{ href: "/portal/dashboard", label: "Dashboard", icon: LayoutDashboard }];
}

const SIDEBAR_KEY = "ecr-sidebar-collapsed";

function useVisibleNav(): NavItem[] {
  const { canAny, session } = useAuth();
  return React.useMemo(
    () =>
      navForRole(session?.role).filter(
        (item) => !item.anyOf || canAny(item.anyOf),
      ),
    [canAny, session?.role],
  );
}

function SidebarNav({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const items = useVisibleNav();
  const { session } = useAuth();
  const isDeputy = session?.role === "deputy_cste";
  const { data: pending } = useQuery({
    queryKey: ["nav-review-count"],
    queryFn: () =>
      api.get<{ awaiting_verification: number }>("/dashboard/pending-actions/"),
    enabled: isDeputy,
    refetchInterval: 60_000,
  });
  const reviewCount = pending?.awaiting_verification ?? 0;

  return (
    <nav
      className="flex-1 overflow-y-auto px-2.5 py-3"
      aria-label="Main navigation"
    >
      <ul className="space-y-1">
        {items.map((item) => {
          const active =
            pathname === item.href ||
            (item.activePrefixes ?? []).some((prefix) => pathname.startsWith(prefix)) ||
            (!item.exact && pathname.startsWith(`${item.href}/`));
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] leading-5 transition-colors duration-150",
                  collapsed && "justify-center px-2 py-2.5",
                  active
                    ? "bg-nav-active font-medium text-white"
                    : "text-[#c5d1dd] hover:bg-nav-hover hover:text-white",
                )}
              >
                <Icon className="size-[17px] shrink-0" strokeWidth={1.75} />
                {!collapsed ? (
                  <>
                    <span className="truncate">{item.label}</span>
                    {item.badge === "review" && reviewCount > 0 ? (
                      <span
                        className="ml-auto rounded-full bg-[#245f93] px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-white num"
                        aria-label={`${reviewCount} reports awaiting review`}
                      >
                        {reviewCount}
                      </span>
                    ) : null}
                  </>
                ) : item.badge === "review" && reviewCount > 0 ? (
                  <span className="absolute mt-[-14px] ml-4 size-2 rounded-full bg-[#d9a441]" aria-hidden />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function BrandMark({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5",
        collapsed && "justify-center gap-0",
      )}
    >
      <span
        className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white"
        aria-hidden
      >
        <img src="/ecr-logo.svg" alt="" className="size-[30px] object-contain" />
      </span>
      {!collapsed ? (
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] font-semibold leading-5 text-white">
            ECR S&amp;T
          </span>
          <span className="block truncate text-[11.5px] leading-4 text-[#8ba0b4]">
            Management System
          </span>
        </span>
      ) : null}
    </div>
  );
}

function AccountArea({ collapsed }: { collapsed: boolean }) {
  const { session, logout } = useAuth();
  const router = useRouter();
  const user = session?.user;
  const initials = (user?.display_name ?? "?")
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^A-Za-z0-9]/g, ""))
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors duration-150",
          "border border-[#243b52] bg-nav-surface hover:bg-nav-hover",
          collapsed && "justify-center px-2",
        )}
        aria-label="Account menu"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#2c4f70] text-[11px] font-semibold text-white">
          {initials}
        </span>
        {!collapsed ? (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-medium leading-4 text-white">
                {user?.display_name ?? "…"}
              </span>
              <span className="mt-0.5 block truncate text-[11.5px] leading-4 text-[#8ba0b4]">
                {user?.designation_abbreviation || session?.role_label}
                {user?.unit_name ? ` · ${user.unit_name}` : ""}
              </span>
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-[#8ba0b4]" aria-hidden />
          </>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={collapsed ? "start" : "end"}
        side={collapsed ? "top" : "top"}
        className="w-60"
      >
        <div className="px-2 py-2 text-sm font-medium">{user?.display_name}</div>
        <div className="-mt-1.5 px-2 pb-2 text-[11.5px] text-muted-foreground">
          {user?.username ? <span className="font-mono">{user.username}</span> : null}
          {user?.employee_code ? ` · ${user.employee_code}` : ""}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/portal/profile")}>
          <UserRound className="mr-2 size-4" /> My profile
        </DropdownMenuItem>
        {session?.role === "cste" ? (
          <DropdownMenuItem onClick={() => router.push("/portal/admin/settings")}>
            <Settings className="mr-2 size-4" /> Settings
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void logout()}>
          <LogOut className="mr-2 size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  const { session } = useAuth();
  const isSse = session?.role === "sse";
  return (
    <div
      className={cn(
        "border-t border-[#243b52]",
        collapsed ? "px-2 py-2.5" : "px-2.5 py-3",
      )}
    >
      {isSse ? (
        <Link
          href="/portal/reports/daily/entry"
          className={cn(
            buttonVariants({ variant: "default" }),
            "mb-2 w-full justify-center",
            collapsed && "size-10 px-0",
          )}
          title={collapsed ? "New DPR" : undefined}
        >
          <FilePlus2 className="size-4" />
          {!collapsed ? "New DPR" : null}
        </Link>
      ) : null}
      <AccountArea collapsed={collapsed} />
      {!collapsed ? (
        <p className="mt-2.5 px-1 text-[10.5px] leading-4 text-[#6f8499]">
          Version 0.1 · Demonstration
        </p>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setHydrated(true);
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_KEY) === "1");
    } catch {
      /* storage unavailable — default expanded */
    }
  }, []);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const sidebarWidth = collapsed ? "lg:w-[68px]" : "lg:w-[236px]";
  const mainOffset = collapsed ? "lg:pl-[68px]" : "lg:pl-[236px]";

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col bg-nav transition-[width] duration-200 ease-[var(--ease-out-quart)] lg:flex",
          sidebarWidth,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between border-b border-[#243b52] px-3.5 py-3",
            collapsed && "justify-center px-2",
          )}
        >
          <Link href="/about" aria-label="About this system">
            <BrandMark collapsed={collapsed} />
          </Link>
          {!collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="rounded-md p-1 text-[#8ba0b4] transition-colors duration-150 hover:bg-nav-hover hover:text-white"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="size-4" strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
        <SidebarNav collapsed={collapsed} />
        <SidebarFooter collapsed={collapsed} />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 left-0 flex w-[260px] flex-col bg-nav shadow-xl">
            <div className="flex items-center justify-between border-b border-[#243b52] px-4 py-3">
              <BrandMark collapsed={false} />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1 text-[#8ba0b4] hover:text-white"
                aria-label="Close navigation"
              >
                <X className="size-5" />
              </button>
            </div>
            <SidebarNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
            <SidebarFooter collapsed={false} />
          </div>
        </div>
      ) : null}

      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-[padding] duration-200 ease-[var(--ease-out-quart)]",
          hydrated ? mainOffset : "lg:pl-[236px]",
        )}
      >
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4">
          <button
            type="button"
            className="rounded-md p-1.5 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>
          <button
            type="button"
            className="hidden rounded-md p-1.5 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground lg:block"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-[18px]" strokeWidth={1.75} />
            ) : (
              <PanelLeftClose className="size-[18px]" strokeWidth={1.75} />
            )}
          </button>

          <div className="ml-auto flex items-center gap-2" />
        </header>

        <main
          key={pathname}
          className="min-w-0 flex-1 animate-fade-in px-6 py-6 lg:px-10 lg:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
