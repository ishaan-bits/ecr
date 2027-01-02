"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

// Demo password banner + account disclosure are opt-in: the value is inlined
// at build time, so the UI only shows them when NEXT_PUBLIC_DEMO_PASSWORD is
// explicitly configured for that deployment (never by default).
const demoPassword = process.env.NEXT_PUBLIC_DEMO_PASSWORD || undefined;
// Every seeded demonstration account, grouped by the three portal roles.
const demoAccountGroups: { group: string; accounts: [string, string][] }[] = [
  {
    group: "Headquarters",
    accounts: [["demo.cste", "CSTE · Hajipur"]],
  },
  {
    group: "Deputy CSTE",
    accounts: [
      ["demo.dycste.dnr", "Deputy · Danapur"],
      ["demo.dycste.dhn", "Deputy · Dhanbad"],
      ["demo.dycste.see", "Deputy · Sonpur"],
      ["demo.dycste.spj", "Deputy · Samastipur"],
      ["demo.dycste.ddu", "Deputy · DDU"],
    ],
  },
  {
    group: "SSE",
    accounts: [
      ["demo.sse.dnr.01", "SSE · Danapur 01"],
      ["demo.sse.dnr.02", "SSE · Danapur 02"],
      ["demo.sse.dhn.01", "SSE · Dhanbad 01"],
      ["demo.sse.dhn.02", "SSE · Dhanbad 02"],
      ["demo.sse.see.01", "SSE · Sonpur 01"],
      ["demo.sse.see.02", "SSE · Sonpur 02"],
      ["demo.sse.spj.01", "SSE · Samastipur 01"],
      ["demo.sse.spj.02", "SSE · Samastipur 02"],
      ["demo.sse.ddu.01", "SSE · DDU 01"],
      ["demo.sse.ddu.02", "SSE · DDU 02"],
    ],
  },
];

/** Understated railway track geometry — original line art, low opacity. */
function TrackIllustration() {
  return (
    <svg
      viewBox="0 0 640 160"
      fill="none"
      aria-hidden
      className="w-full max-w-lg text-white/10"
    >
      {/* Two rails converging slightly toward the horizon */}
      <path d="M40 140 L300 60" stroke="currentColor" strokeWidth="1.5" />
      <path d="M90 148 L320 64" stroke="currentColor" strokeWidth="1.5" />
      {/* Sleepers */}
      {Array.from({ length: 9 }).map((_, i) => {
        const t = i / 8;
        const x1 = 40 + t * 260;
        const y1 = 140 - t * 80;
        const x2 = 90 + t * 230;
        const y2 = 148 - t * 84;
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="currentColor"
            strokeWidth="1"
          />
        );
      })}
      {/* Distant signal post */}
      <line x1="470" y1="40" x2="470" y2="120" stroke="currentColor" strokeWidth="1.5" />
      <rect x="462" y="34" width="16" height="26" rx="3" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="470" cy="44" r="3" fill="currentColor" />
      {/* Subtle horizon line */}
      <line x1="0" y1="152" x2="640" y2="152" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/**
 * Collapsible demonstration section rendered below the sign-in form.
 * Closed by default so the sign-in screen stays clean; the grouped account
 * grid appears only once the disclosure is opened.
 */
function DemoAccountsDisclosure({
  busy,
  selected,
  onSelect,
}: {
  busy: boolean;
  selected: string;
  onSelect: (name: string) => void;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <section
      aria-label="Demonstration accounts"
      className="rounded-lg border border-border bg-card"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="demo-accounts-panel"
        className="flex w-full items-center justify-between gap-3 rounded-lg px-4 py-3 text-left transition-colors duration-150 hover:bg-secondary"
      >
        <span className="min-w-0">
          <span className="block text-[13.5px] font-semibold leading-5">
            Demonstration accounts
          </span>
          {!open ? (
            <span className="mt-0.5 block text-[12.5px] leading-4 text-muted-foreground">
              Show the 16 seeded demonstration accounts
            </span>
          ) : null}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div id="demo-accounts-panel" className="border-t border-border p-4">
          <p className="mb-3 text-[12.5px] text-muted-foreground">
            Select an account to fill in both sign-in fields.
          </p>
          <div className="max-h-[320px] space-y-3 overflow-y-auto rounded-md border border-border p-3">
            {demoAccountGroups.map(({ group, accounts }) => (
              <div key={group}>
                <div className="mb-1.5 text-[11px] font-medium text-[#495869]">
                  {group}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {accounts.map(([name, role]) => (
                    <button
                      key={name}
                      type="button"
                      disabled={busy}
                      aria-pressed={selected === name}
                      onClick={() => onSelect(name)}
                      className="rounded-md border border-border bg-white px-2.5 py-1.5 text-left transition-colors duration-150 hover:border-border-strong hover:bg-[#f8fafc] focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-[#eff6fc]"
                    >
                      <code className="block truncate text-[11.5px] font-semibold">
                        {name}
                      </code>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {role}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Institutional sign-in screen served at both `/` and `/login`. */
export function LoginScreen() {
  const router = useRouter();
  const { session, loading, expired, login } = useAuth();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const usernameMissing = touched && !username.trim();
  const passwordMissing = touched && !password;

  React.useEffect(() => {
    if (loading || !session?.authenticated) return;
    if (session.must_change_password) router.replace("/portal/profile/change-password");
    else router.replace(session.default_destination || "/portal/dashboard");
  }, [loading, session, router]);

  const signIn = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setTouched(true);
    if (!username.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      // Session state updates via AuthProvider; the effect above redirects.
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Sign in failed. Check that the backend is running.");
      }
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between bg-nav px-12 py-10 lg:flex">
        <img
          src="/images/login-night-web.jpg"
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full object-cover object-[center_40%] opacity-40"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-nav/70 via-nav/75 to-nav/95"
          aria-hidden
        />

        <div className="relative">
          <Link href="/about" className="inline-flex items-center gap-3">
            <span
              className="flex size-10 items-center justify-center overflow-hidden rounded-md bg-white"
              aria-hidden
            >
              <img src="/ecr-logo.svg" alt="" className="size-9 object-contain" />
            </span>
            <span>
              <span className="block text-[15px] font-semibold leading-5 text-white">
                East Central Railway
              </span>
              <span className="block text-[12.5px] leading-5 text-[#aebdcb]">
                Signal &amp; Telecommunication Department
              </span>
            </span>
          </Link>

          <div className="mt-16 max-w-md">
            <p className="text-[12.5px] font-medium leading-5 text-[#aebdcb]">
              Zonal Headquarters, Hajipur
            </p>
            <h1 className="mt-3 text-[30px] font-semibold leading-9 tracking-[-0.015em] text-white">
              Project Monitoring &amp;
              <br />
              Reporting Portal
            </h1>
            <p className="mt-4 max-w-sm text-[14px] leading-6 text-[#c6d2dd]">
              Centralised access to project progress, daily reporting and
              departmental operations.
            </p>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 px-12">
          <div className="max-w-lg opacity-90">
            <TrackIllustration />
          </div>
        </div>

        {!demoPassword ? (
          <div className="relative z-10 flex items-end justify-between gap-6">
            <p className="max-w-xs text-[12px] leading-5 text-[#aebdcb]">
              Authorised departmental access only. All activity is recorded
              against your identity.
            </p>
          </div>
        ) : null}
      </div>

      {/* Form panel */}
      <div className="flex flex-col justify-center bg-white px-5 py-10 lg:bg-[#f8fafc]">
        <div className="mx-auto w-full max-w-[380px]">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Link href="/about" className="flex items-center gap-2">
              <span
                className="flex size-8 items-center justify-center overflow-hidden rounded-md bg-white"
                aria-hidden
              >
                <img src="/ecr-logo.svg" alt="" className="size-7 object-contain" />
              </span>
              <span className="text-[14px] font-semibold">ECR S&amp;T</span>
            </Link>
            <Link href="/about" className="text-[13px] font-medium text-primary hover:underline">
              About this system
            </Link>
          </div>

          <h2 className="text-2xl font-semibold leading-8 tracking-[-0.01em]">
            Employee sign in
          </h2>
          <p className="mt-1.5 text-[13.5px] text-muted-foreground">
            Use your departmental credentials to continue.
          </p>

          <form className="mt-6 space-y-4" onSubmit={signIn} noValidate>
            {demoPassword && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#cfdff0] bg-[#eff6fc] px-3 py-2.5 text-[13px] text-[#245f93]">
                <span>
                  Demo password:{" "}
                  <code className="select-all font-semibold">{demoPassword}</code>
                </span>
                <button
                  type="button"
                  onClick={() => setPassword(demoPassword)}
                  className="font-medium underline underline-offset-2"
                >
                  Use password
                </button>
              </div>
            )}
            {expired ? (
              <p role="status" className="text-[13px] text-[#996515]">
                Your session has expired. Sign in again to continue.
              </p>
            ) : null}
            {error ? (
              <div
                role="alert"
                className="rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-3 py-2.5 text-[13px] leading-5 text-[#b42318]"
              >
                {error}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-[12.5px] font-medium text-[#495869]"
              >
                Employee ID or username
              </label>
              <input
                id="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={usernameMissing || undefined}
                aria-describedby={usernameMissing ? "username-error" : undefined}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="e.g. ECR12345 or demo.sse.see.01"
                className="h-10 w-full rounded-md border border-border-strong bg-white px-3 text-[13.5px] transition-colors duration-150 placeholder:text-[#8a97a4] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
              {usernameMissing ? (
                <p id="username-error" role="alert" className="mt-1 text-[12px] text-[#b42318]">
                  Enter your employee ID or username.
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-[12.5px] font-medium text-[#495869]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  aria-invalid={passwordMissing || undefined}
                  aria-describedby={passwordMissing ? "password-error" : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="h-10 w-full rounded-md border border-border-strong bg-white px-3 pr-10 text-[13.5px] transition-colors duration-150 placeholder:text-[#8a97a4] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#68778a] transition-colors duration-150 hover:bg-muted hover:text-foreground"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="size-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
              {passwordMissing ? (
                <p id="password-error" role="alert" className="mt-1 text-[12px] text-[#b42318]">
                  Enter your password.
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              className="h-10 w-full"
              disabled={busy}
            >
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <p className="mt-4 text-[12.5px] leading-5 text-muted-foreground">
            For account assistance, contact your system administrator.
          </p>

          {demoPassword ? (
            <div className="mt-6">
              <DemoAccountsDisclosure
                busy={busy}
                selected={username}
                onSelect={(name) => {
                  setUsername(name);
                  setPassword(demoPassword);
                  setError(null);
                }}
              />
            </div>
          ) : null}

          <div className="mt-8 border-t border-border pt-4">
            <p className="text-[12px] leading-5 text-muted-foreground">
              East Central Railway · Hajipur
              <br />
              Internal management portal
            </p>
            <p className="mt-2 text-[11.5px] text-[#8a97a4]">
              Demonstration prototype · Version 0.1
            </p>
            <p className="mt-1 text-[11.5px]">
              <Link href="/about" className="text-primary hover:underline underline-offset-2">
                About this system
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
