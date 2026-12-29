"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  Clock,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  HardHat,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Table2,
  TrainFront,
  UserCog,
  UserRound,
  Users,
  X,
  Activity as ActivityIcon,
  LayoutGrid,
} from "lucide-react";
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
}

interface NavSection {
  section: string;
  items: NavItem[];
}

const NAV: NavSection[] = [
  {
    section: "Overview",
    items: [
      { href: "/portal/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/portal/my-workspace", label: "My workspace", icon: LayoutGrid, anyOf: ["dpr.view", "projects.view"] },
      {
        href: "/portal/headquarters",
        label: "Headquarters",
        icon: Building2,
        anyOf: ["dashboard.view_zone"],
      },
      {
        href: "/portal/divisions",
        label: "Divisions",
        icon: Building2,
        anyOf: ["dashboard.view_division"],
      },
      {
        href: "/portal/organisation",
        label: "Organisation",
        icon: Network,
        anyOf: ["organisation.view"],
      },
    ],
  },
  {
    section: "Projects",
    items: [
      { href: "/portal/projects", label: "Projects", icon: FolderKanban, anyOf: ["projects.view"] },
      { href: "/portal/activities", label: "Activities", icon: ActivityIcon, anyOf: ["activities.view"] },
      { href: "/portal/contractors", label: "Contractors", icon: HardHat, anyOf: ["contractors.view"] },
    ],
  },
  {
    section: "Reports",
    items: [
      { href: "/portal/reports/daily/entry", label: "Record daily progress", icon: ClipboardList, anyOf: ["dpr.create"] },
      { href: "/portal/reports/daily", label: "Daily reports", icon: ClipboardList, anyOf: ["dpr.view"] },
      { href: "/portal/reports/weekly", label: "Weekly reports", icon: CalendarRange, anyOf: ["weekly.view"] },
      {
        href: "/portal/reports/excel",
        label: "Excel imports",
        icon: Table2,
        anyOf: ["excel_import.upload", "excel_import.view_own_history", "excel_import.view_scoped_history"],
      },
    ],
  },
  {
    section: "Monitoring",
    items: [
      { href: "/portal/monitoring/deadlines", label: "Deadlines", icon: Clock, anyOf: ["projects.view"] },
      { href: "/portal/monitoring/manpower", label: "Manpower", icon: Users, anyOf: ["manpower.view"] },
      { href: "/portal/monitoring/history", label: "Activity history", icon: History, anyOf: ["audit.view"] },
    ],
  },
  {
    section: "Administration",
    items: [
      { href: "/portal/admin/users", label: "Employees", icon: UserCog, anyOf: ["users.view"] },
      { href: "/portal/admin/roles", label: "Roles and access", icon: Users, anyOf: ["roles.view"] },
      { href: "/portal/admin/settings", label: "Settings", icon: Settings, anyOf: ["settings.manage"] },
    ],
  },
];

const CRUMBS: { match: RegExp; label: string; parent?: { href: string; label: string } }[] = [
  { match: /^\/portal\/dashboard$/, label: "Dashboard" },
  { match: /^\/portal\/my-workspace$/, label: "My workspace" },
  { match: /^\/portal\/headquarters$/, label: "Headquarters" },
  { match: /^\/portal\/divisions$/, label: "Divisions" },
  { match: /^\/portal\/divisions\/\d+\/dashboard$/, label: "Division dashboard", parent: { href: "/portal/divisions", label: "Divisions" } },
  { match: /^\/portal\/divisions\/\d+/, label: "Division", parent: { href: "/portal/divisions", label: "Divisions" } },
  { match: /^\/portal\/organisation$/, label: "Organisation" },
  { match: /^\/portal\/projects$/, label: "Projects" },
  { match: /^\/portal\/projects\/\d+/, label: "Project", parent: { href: "/portal/projects", label: "Projects" } },
  { match: /^\/portal\/activities$/, label: "Activities" },
  { match: /^\/portal\/contractors$/, label: "Contractors" },
  { match: /^\/portal\/reports\/daily\/entry/, label: "Record daily progress", parent: { href: "/portal/reports/daily", label: "Daily reports" } },
  { match: /^\/portal\/reports\/daily$/, label: "Daily reports" },
  { match: /^\/portal\/reports\/weekly$/, label: "Weekly reports" },
  { match: /^\/portal\/reports\/excel$/, label: "Excel imports" },
  { match: /^\/portal\/monitoring\/deadlines$/, label: "Deadlines" },
  { match: /^\/portal\/monitoring\/manpower$/, label: "Manpower" },
  { match: /^\/portal\/monitoring\/history$/, label: "Activity history" },
  { match: /^\/portal\/admin\/users$/, label: "Employees" },
  { match: /^\/portal\/admin\/roles$/, label: "Roles and access" },
  { match: /^\/portal\/admin\/settings$/, label: "Settings" },
  { match: /^\/portal\/administration$/, label: "Administration" },
  { match: /^\/portal\/profile\/change-password$/, label: "Change password", parent: { href: "/portal/profile", label: "My profile" } },
  { match: /^\/portal\/profile$/, label: "My profile" },
];

const SIDEBAR_KEY = "ecr-sidebar-collapsed";

function useVisibleNav(): NavSection[] {
  const { canAny } = useAuth();
  return React.useMemo(
    () =>
      NAV.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.anyOf || canAny(item.anyOf)),
      })).filter((group) => group.items.length > 0),
    [canAny],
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
  const sections = useVisibleNav();
  return (
    <nav
      className="flex-1 overflow-y-auto px-2.5 py-3"
      aria-label="Main navigation"
    >
      {sections.map((group) => (
        <div key={group.section} className="mb-4">
          {!collapsed ? (
            <div className="px-2.5 pb-1.5 text-[11.5px] font-semibold leading-4 text-[#8ba0b4]">
              {group.section}
            </div>
          ) : (
            <div className="mx-2 mb-1.5 border-t border-[#243b52]" aria-hidden />
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== "/portal/reports/daily" && pathname.startsWith(`${item.href}/`));
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13.5px] leading-5 transition-colors duration-150",
                      collapsed && "justify-center px-2 py-2",
                      active
                        ? "bg-nav-active font-medium text-white"
                        : "text-[#c5d1dd] hover:bg-nav-hover hover:text-white",
                    )}
                  >
                    <Icon className="size-[17px] shrink-0" strokeWidth={1.75} />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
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
        className="flex size-8 shrink-0 items-center justify-center rounded-md border border-[#2c4a66] bg-nav-surface text-[#9ec2e0]"
        aria-hidden
      >
        <TrainFront className="size-[18px]" strokeWidth={1.75} />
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
        <DropdownMenuItem onClick={() => router.push("/portal/profile#assignments")}>
          <LayoutGrid className="mr-2 size-4" />
          {(session?.assignments.length ?? 0) > 1 ? "Switch workspace" : "My assignments"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/portal/profile/change-password")}>
          <Settings className="mr-2 size-4" /> Change password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void logout()}>
          <LogOut className="mr-2 size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      className={cn(
        "border-t border-[#243b52]",
        collapsed ? "px-2 py-2.5" : "px-2.5 py-3",
      )}
    >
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

  const crumb = CRUMBS.find((entry) => entry.match.test(pathname));
  const items = [
    ...(crumb?.parent ? [{ label: crumb.parent.label, href: crumb.parent.href }] : []),
    ...(crumb ? [{ label: crumb.label }] : []),
  ];

  const sidebarWidth = collapsed ? "lg:w-[68px]" : "lg:w-[236px]";
  const mainOffset = collapsed ? "lg:pl-[68px]" : "lg:pl-[236px]";

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col bg-nav transition-[width] duration-150 lg:flex",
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
          "flex min-w-0 flex-1 flex-col transition-[padding] duration-150",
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

          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center gap-1.5 text-[13px]"
          >
            {items.length === 0 ? (
              <span className="text-muted-foreground">Management Portal</span>
            ) : (
              items.map((item, index) => (
                <React.Fragment key={`${item.label}-${index}`}>
                  {index > 0 ? (
                    <span className="text-[#9aa6b2]" aria-hidden>
                      /
                    </span>
                  ) : null}
                  {item.href ? (
                    <Link
                      href={item.href}
                      className="text-muted-foreground transition-colors duration-150 hover:text-primary"
                    >
                      {item.label}
                    </Link>
                  ) : (
                    <span className="truncate font-medium text-foreground">{item.label}</span>
                  )}
                </React.Fragment>
              ))
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2" />
        </header>

        <main className="min-w-0 flex-1 px-5 py-5 lg:px-7 lg:py-6">{children}</main>
      </div>
    </div>
  );
}
