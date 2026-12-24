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
  Settings,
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
      { href: "/portal/my-workspace", label: "My Workspace", icon: LayoutGrid, anyOf: ["dpr.view", "projects.view"] },
      {
        href: "/portal/headquarters",
        label: "Headquarters Overview",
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
        label: "Organisational Structure",
        icon: Network,
        anyOf: ["organisation.view"],
      },
    ],
  },
  {
    section: "Projects",
    items: [
      { href: "/portal/projects", label: "My Projects", icon: FolderKanban, anyOf: ["projects.view"] },
      { href: "/portal/activities", label: "Project Activities", icon: ActivityIcon, anyOf: ["activities.view"] },
      { href: "/portal/contractors", label: "Contractors and Agencies", icon: HardHat, anyOf: ["contractors.view"] },
    ],
  },
  {
    section: "Reporting",
    items: [
      { href: "/portal/reports/daily/entry", label: "Record Daily Progress", icon: ClipboardList, anyOf: ["dpr.create"] },
      { href: "/portal/reports/daily", label: "Daily Progress Reports", icon: ClipboardList, anyOf: ["dpr.view"] },
      { href: "/portal/reports/weekly", label: "Weekly Progress Reports", icon: CalendarRange, anyOf: ["weekly.view"] },
    ],
  },
  {
    section: "Monitoring",
    items: [
      { href: "/portal/monitoring/deadlines", label: "Deadlines and Delays", icon: Clock, anyOf: ["projects.view"] },
      { href: "/portal/monitoring/manpower", label: "Manpower", icon: Users, anyOf: ["manpower.view"] },
      { href: "/portal/monitoring/history", label: "Audit History", icon: History, anyOf: ["audit.view"] },
    ],
  },
  {
    section: "Administration",
    items: [
      { href: "/portal/admin/users", label: "Employee Accounts", icon: UserCog, anyOf: ["users.view"] },
      { href: "/portal/admin/roles", label: "Roles and Permissions", icon: Users, anyOf: ["roles.view"] },
      { href: "/portal/admin/settings", label: "Settings", icon: Settings, anyOf: ["settings.manage"] },
    ],
  },
];

const CRUMBS: { match: RegExp; label: string; parent?: { href: string; label: string } }[] = [
  { match: /^\/portal\/dashboard$/, label: "Dashboard" },
  { match: /^\/portal\/my-workspace$/, label: "My Workspace" },
  { match: /^\/portal\/headquarters$/, label: "Headquarters Overview" },
  { match: /^\/portal\/divisions$/, label: "Divisions" },
  { match: /^\/portal\/divisions\/\d+\/dashboard$/, label: "Division Dashboard", parent: { href: "/portal/divisions", label: "Divisions" } },
  { match: /^\/portal\/divisions\/\d+/, label: "Division", parent: { href: "/portal/divisions", label: "Divisions" } },
  { match: /^\/portal\/organisation$/, label: "Organisational Structure" },
  { match: /^\/portal\/projects$/, label: "All Projects" },
  { match: /^\/portal\/projects\/\d+/, label: "Project", parent: { href: "/portal/projects", label: "All Projects" } },
  { match: /^\/portal\/activities$/, label: "Project Activities" },
  { match: /^\/portal\/contractors$/, label: "Contractors and Agencies" },
  { match: /^\/portal\/reports\/daily\/entry/, label: "Record Daily Progress", parent: { href: "/portal/reports/daily", label: "Daily Progress Reports" } },
  { match: /^\/portal\/reports\/daily$/, label: "Daily Progress Reports" },
  { match: /^\/portal\/reports\/weekly$/, label: "Weekly Progress Reports" },
  { match: /^\/portal\/monitoring\/deadlines$/, label: "Deadlines and Delays" },
  { match: /^\/portal\/monitoring\/manpower$/, label: "Manpower" },
  { match: /^\/portal\/monitoring\/history$/, label: "Activity History" },
  { match: /^\/portal\/admin\/users$/, label: "Employee Accounts" },
  { match: /^\/portal\/admin\/roles$/, label: "Roles and Permissions" },
  { match: /^\/portal\/admin\/settings$/, label: "Settings" },
  { match: /^\/portal\/administration$/, label: "Administration" },
  { match: /^\/portal\/profile\/change-password$/, label: "Change Password", parent: { href: "/portal/profile", label: "My Profile" } },
  { match: /^\/portal\/profile$/, label: "My Profile" },
];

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

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const sections = useVisibleNav();
  return (
    <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label="Main navigation">
      {sections.map((group) => (
        <div key={group.section} className="mb-4">
          <div className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#7d92a6]">
            {group.section}
          </div>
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
                    className={cn(
                      "flex items-center gap-2.5 rounded-[3px] px-2.5 py-[7px] text-[13px] transition-colors",
                      active
                        ? "bg-[#1d3b57] font-medium text-white shadow-[inset_2px_0_0_0_#5b9bd1]"
                        : "text-[#c3d0dc] hover:bg-[#1a3247] hover:text-white",
                    )}
                  >
                    <Icon className="size-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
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

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[3px] border border-[#33506b] bg-[#1d3b57] text-[#9ec6e8]">
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <path d="M4 17h16M6 17V9a6 6 0 0 1 12 0v8M9 20l1.5-3M15 20l-1.5-3" strokeLinecap="round" />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-semibold leading-4 text-white">ECR S&amp;T</span>
        <span className="block truncate text-[11px] leading-4 text-[#8ea3b5]">Management System</span>
      </span>
    </div>
  );
}

function AccountMenu() {
  const { session, logout } = useAuth();
  const router = useRouter();
  const user = session?.user;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
          className="flex max-w-[240px] items-center gap-2 rounded-[3px] border border-border bg-white px-2 py-1 text-left hover:bg-muted"
          aria-label="Account menu"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#e8eef4] text-[10.5px] font-semibold text-[#1c4f7a]">
            {(user?.display_name ?? "?").trim().charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-medium leading-4 text-foreground">
              {user?.display_name ?? "…"}
            </span>
            <span className="block truncate text-[11px] leading-4 text-muted-foreground">
              {user?.designation_abbreviation || session?.role_label}
              {user?.unit_name ? ` · ${user.unit_name}` : ""}
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="truncate px-2 py-2 text-sm font-medium">{user?.display_name}</div>
        <div className="-mt-2 px-2 pb-1.5 text-[11.5px] text-muted-foreground">
          {user?.username ? <span className="font-mono">{user.username}</span> : null}
          {user?.employee_code ? ` · ${user.employee_code}` : ""}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/portal/profile")}>
          <UserRound className="mr-2 size-4" /> My profile
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/portal/profile#assignments")}>
          <LayoutGrid className="mr-2 size-4" /> {(session?.assignments.length ?? 0) > 1 ? "Switch workspace" : "My assignments"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/portal/profile/change-password")}>
          <Settings className="mr-2 size-4" /> Change password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => void logout()}
        >
          <LogOut className="mr-2 size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const crumb = CRUMBS.find((entry) => entry.match.test(pathname));
  const items = [
    { label: "Management Portal", href: "/portal/dashboard" },
    ...(crumb?.parent ? [{ label: crumb.parent.label, href: crumb.parent.href }] : []),
    ...(crumb ? [{ label: crumb.label }] : []),
  ];

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[228px] flex-col bg-nav lg:flex">
        <div className="border-b border-[#22384c] px-4 py-3.5">
          <Link href="/about" aria-label="About this system">
            <BrandMark />
          </Link>
        </div>
        <SidebarNav />
        <div className="border-t border-[#22384c] px-4 py-3">
          <p className="text-[10.5px] uppercase tracking-[0.08em] text-[#7d92a6]">
            Demonstration prototype
          </p>
          <p className="mt-0.5 text-[11px] text-[#8ea3b5]">Version 0.1 · Internal use only</p>
        </div>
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
            <div className="flex items-center justify-between border-b border-[#22384c] px-4 py-3.5">
              <BrandMark />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="text-[#8ea3b5] hover:text-white"
                aria-label="Close navigation"
              >
                <X className="size-5" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[228px]">
        <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-border bg-card px-4">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>

          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-[12.5px] sm:flex">
            {items.map((item, index) => (
              <React.Fragment key={`${item.label}-${index}`}>
                {index > 0 ? <span className="text-[#aab4be]">/</span> : null}
                {item.href ? (
                  <Link href={item.href} className="text-muted-foreground hover:text-primary hover:underline underline-offset-2">
                    {item.label}
                  </Link>
                ) : (
                  <span className="truncate font-medium text-foreground">{item.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <AccountMenu />
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-4 lg:px-6 lg:py-5">{children}</main>
      </div>
    </div>
  );
}
