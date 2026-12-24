"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

function brandMark(size = "size-9", icon = "size-5") {
  return (
    <span className={`flex ${size} shrink-0 items-center justify-center rounded-[3px] border border-[#33506b] bg-[#1d3b57] text-[#9ec6e8]`}>
      <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        <path d="M4 17h16M6 17V9a6 6 0 0 1 12 0v8M9 20l1.5-3M15 20l-1.5-3" strokeLinecap="round" />
      </svg>
    </span>
  );
}

// Demo password banner + account picker are opt-in: the value is inlined at
// build time, so the UI only shows them when NEXT_PUBLIC_DEMO_PASSWORD is
// explicitly configured for that deployment (never by default).
const demoPassword = process.env.NEXT_PUBLIC_DEMO_PASSWORD || undefined;
const demoAccounts = [
  ["demo.je.see", "JE · Sonpur ABS"],
  ["demo.je.dhn", "JE · Dhanbad OFC"],
  ["demo.sse.see", "SSE · Sonpur ABS"],
  ["demo.dste.see", "DSTE · Sonpur"],
  ["demo.srdste.see", "Sr. DSTE · Sonpur"],
  ["demo.srdste.dnr", "Sr. DSTE · Danapur"],
  ["demo.pcste", "PCSTE · Headquarters"],
  ["demo.hq", "Dy. CSTE · Headquarters"],
  ["demo.viewer", "Viewer · Sonpur"],
  ["demo.admin", "System administrator"],
];

/** Institutional sign-in screen served at both `/` and `/login`. */
export function LoginScreen() {
  const router = useRouter();
  const { session, loading, expired, login } = useAuth();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const accountPicker = demoPassword && (
    <section aria-label="Demo accounts" className="rounded-[5px] border border-[#33506b] bg-nav p-4 text-white">
      <h2 className="text-[15px] font-semibold">Demo accounts</h2>
      <p className="mb-3 mt-1 text-[12.5px] text-[#c3d0dc]">Select an account to fill in both sign-in fields.</p>
      <div className="grid grid-cols-2 gap-2">
        {demoAccounts.map(([name, role]) => (
          <button
            key={name}
            type="button"
            disabled={busy}
            aria-pressed={username === name}
            onClick={() => {
              setUsername(name);
              setPassword(demoPassword);
              setError(null);
            }}
            className="rounded-[4px] border border-[#33506b] bg-[#1a3247] px-2.5 py-2 text-left hover:border-[#9ec6e8] focus-visible:outline-2 focus-visible:outline-white aria-pressed:border-[#9ec6e8] aria-pressed:bg-[#244967]"
          >
            <code className="block text-[12px] font-semibold sm:text-[13px]">{name}</code>
            <span className="block text-[11.5px] text-[#c3d0dc]">{role}</span>
          </button>
        ))}
      </div>
    </section>
  );

  React.useEffect(() => {
    if (loading || !session?.authenticated) return;
    if (session.must_change_password) router.replace("/portal/profile/change-password");
    else router.replace(session.default_destination || "/portal/dashboard");
  }, [loading, session, router]);

  const signIn = async (event?: React.FormEvent) => {
    event?.preventDefault();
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
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between gap-6 bg-nav px-10 py-8 lg:flex">
        <div>
          <Link href="/about" className="inline-flex items-center gap-2.5">
            {brandMark("size-9", "size-5")}
            <span>
              <span className="block text-[15px] font-semibold leading-5 text-white">ECR S&amp;T</span>
              <span className="block text-[11.5px] leading-5 text-[#8ea3b5]">Management System</span>
            </span>
          </Link>

          <div className={demoPassword ? "mt-7 max-w-md" : "mt-14 max-w-md"}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7d92a6]">
              Signal &amp; Telecommunication Department
            </p>
            <h1 className="mt-3 text-[30px] font-semibold leading-9 text-white">
              Integrated Project Monitoring &amp; Reporting Portal
            </h1>
            <p className="mt-4 text-[13.5px] leading-6 text-[#c3d0dc]">
              Sign in with the credentials issued to you by your system administrator to record
              daily progress, track physical completion against planned scope and generate weekly
              reports for headquarters and the five divisions of East Central Railway.
            </p>
          </div>
        </div>

        {accountPicker || <div className="rounded-[4px] border border-[#2b445c] bg-[#1a3247] px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7d92a6]">
            Authorised access only
          </p>
          <p className="mt-1 text-[12px] leading-5 text-[#c3d0dc]">
            This is an internal departmental system. All activity is recorded against your
            identity. For account access or password assistance, contact your system
            administrator.
          </p>
        </div>}
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-background px-5 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <Link href="/about" className="flex items-center gap-2">
              {brandMark("size-8", "size-4")}
              <span className="text-[14px] font-semibold">ECR S&amp;T</span>
            </Link>
            <Link href="/about" className="text-[13px] font-medium text-primary hover:underline">
              About this system
            </Link>
          </div>

          <h2 className="text-[20px] font-semibold">Sign in</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            East Central Railway · Employee access
          </p>

          <form className="mt-5 space-y-3.5" onSubmit={signIn}>
            {demoPassword && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#c7d7e6] bg-[#edf4fa] px-3 py-2.5 text-[13px] text-[#1c4f7a]">
                <span>Demo password: <code className="select-all font-semibold">{demoPassword}</code></span>
                <button type="button" onClick={() => setPassword(demoPassword)} className="font-medium underline underline-offset-2">
                  Use password
                </button>
              </div>
            )}
            {expired && <p role="status" className="text-sm text-amber-900">Your session has expired. Sign in again to continue.</p>}
            {error ? (
              <div
                role="alert"
                className="rounded-[3px] border border-[#f0c9c4] bg-[#fbeae8] px-3 py-2 text-[12.5px] text-[#8f1d14]"
              >
                {error}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="username"
                className="mb-1 block text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground"
              >
                Employee ID / Username
              </label>
              <input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Employee ID or username"
                className="h-9 w-full rounded-[3px] border border-input bg-white px-3 text-[13.5px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                className="h-9 w-full rounded-[3px] border border-input bg-white px-3 text-[13.5px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>

            <Button
              type="submit"
              className="h-9 w-full"
              disabled={loading || busy || !username || !password}
            >
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          {accountPicker && <div className="mt-5 lg:hidden">{accountPicker}</div>}

          <div className="mt-6 flex items-start gap-2 rounded-[4px] border border-border bg-card p-3.5 text-[12px] leading-5 text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.75} />
            <p>
              Sessions expire after 12 hours of inactivity. Multiple role assignments, if any,
              are selected after sign-in. Need help? Contact your system administrator for
              password assistance.
            </p>
          </div>

          <p className="mt-5 text-[11.5px] leading-4 text-muted-foreground">
            <Link href="/about" className="font-medium text-primary hover:underline">
              About this system
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
