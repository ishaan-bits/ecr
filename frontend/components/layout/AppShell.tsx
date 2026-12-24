"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CalendarRange,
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
  ShieldCheck,
  UserCog,
  Users,
  X,
  Activity as ActivityIcon,
} from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/lib/auth";
import { DEMO_ACCOUNTS } from "@/lib/demo-accounts";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

interface NavSection {
  section: string;
  items: NavItem[];
}

const NAV: NavSection[] = [
  {
    section: "Overview",
    items: [
      { href: "/portal/dashboard", label: "Headquarters Dashboard", icon: LayoutDashboard },
      { href: "/portal/divisions", label: "Divisions", icon: Building2 },
      { href: "/portal/organisation", label: "Organisational Structure", icon: Network },
    ],
  },
  {
    section: "Projects",
    items: [
      { href: "/portal/projects", label: "All Projects", icon: FolderKanban },
      { href: "/portal/activities", label: "Project Activities", icon: ActivityIcon },
      { href: "/portal/contractors", label: "Contractors and Agencies", icon: HardHat },
    ],
  },
  {
    section: "Reporting",
    items: [
      { href: "/portal/reports/daily", label: "Daily Progress Reports", icon: ClipboardList },
      { href: "/portal/reports/weekly", label: "Weekly Progress Reports", icon: CalendarRange },
    ],
  },
  {
    section: "Monitoring",
    items: [
      { href: "/portal/monitoring/deadlines", label: "Deadlines and Delays", icon: Clock },
      { href: "/portal/monitoring/manpower", label: "Manpower", icon: Users },
      { href: "/portal/monitoring/history", label: "Activity History", icon: History },
    ],
  },
  {
    section: "Administration",
    items: [
      { href: "/portal/admin/users", label: "Users and Roles", icon: UserCog },
      { href: "/portal/admin/settings", label: "Settings", icon: Settings },
    ],
  },
];

const CRUMBS: { match: RegExp; label: string; parent?: { href: string; label: string } }[] = [
  { match: /^\/portal\/dashboard$/, label: "Headquarters Dashboard" },
  { match: /^\/portal\/divisions$/, label: "Divisions" },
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
  { match: /^\/portal\/admin\/users$/, label: "Users and Roles" },
  { match: /^\/portal\/admin\/settings$/, label: "Settings" },
];

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label="Main navigation">
      {NAV.map((group) => (
        <div key={group.section} className="mb-4">
          <div className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#7d92a6]">
            {group.section}
          </div>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== "/portal/dashboard" && pathname.startsWith(`${item.href}/`));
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

function DemoRoleSwitcher() {
  const { session, switchDemoRole, loading } = useAuth();
  const [busy, setBusy] = React.useState(false);
  const current = DEMO_ACCOUNTS.find((account) => session?.user?.username === account.username);

  if (!session?.demo_role_switching) return null;

  return (
    <label className="flex items-center gap-2">
      <span className="hidden text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground xl:inline">
        Demo role
      </span>
      <select
        className="h-8 max-w-[230px] cursor-pointer rounded-[3px] border border-input bg-white px-2 text-[12.5px] text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40 disabled:opacity-60"
        value={current?.username ?? ""}
        disabled={busy || loading}
        aria-label="Switch demonstration role"
        onChange={async (event) => {
          const username = event.target.value;
          if (!username) return;
          setBusy(true);
          try {
            await switchDemoRole(username);
          } finally {
            setBusy(false);
          }
        }}
      >
        <option value="">
          {session.authenticated ? "Select role…" : "Sign in as…"}
        </option>
        {DEMO_ACCOUNTS.map((account) => (
          <option key={account.username} value={account.username}>
            {account.label} — {account.scope}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, logout } = useAuth();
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
          <Link href="/" aria-label="Landing page">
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
            <span className="hidden items-center gap-1.5 rounded-[3px] border border-[#eeddbb] bg-[#faf1e0] px-2 py-1 text-[11px] font-medium text-[#8a5610] xl:inline-flex">
              <ShieldCheck className="size-3.5" strokeWidth={2} />
              Demonstration mode
            </span>

            <DemoRoleSwitcher />

            <div className="hidden h-5 w-px bg-border sm:block" />

            <div className="hidden text-right sm:block">
              <div className="text-[12.5px] font-medium leading-4 text-foreground">
                {session?.user?.display_name ?? (session?.authenticated === false ? "Guest viewer" : "…")}
              </div>
              <div className="text-[11px] leading-4 text-muted-foreground">
                {session?.role_label ?? ""}
                {session?.user?.unit_code ? ` · ${session.user.unit_code}` : ""}
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push("/");
              }}
              className="flex size-8 items-center justify-center rounded-[3px] border border-border bg-white text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-4 lg:px-6 lg:py-5">{children}</main>
      </div>
    </div>
  );
}
