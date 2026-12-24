"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/demo-accounts";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const router = useRouter();
  const { session, loading, login } = useAuth();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!loading && session?.authenticated) router.replace("/portal/dashboard");
  }, [loading, session, router]);

  const signIn = async (user: string, pass: string) => {
    setBusy(true);
    setError(null);
    try {
      await login(user, pass);
      router.push("/portal/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Sign in failed. Check that the backend is running.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between bg-nav px-10 py-8 lg:flex">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-[3px] border border-[#33506b] bg-[#1d3b57] text-[#9ec6e8]">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                <path d="M4 17h16M6 17V9a6 6 0 0 1 12 0v8M9 20l1.5-3M15 20l-1.5-3" strokeLinecap="round" />
              </svg>
            </span>
            <span>
              <span className="block text-[15px] font-semibold leading-5 text-white">ECR S&amp;T</span>
              <span className="block text-[11.5px] leading-5 text-[#8ea3b5]">Management System</span>
            </span>
          </Link>

          <div className="mt-14 max-w-md">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7d92a6]">
              Signal &amp; Telecommunication Department
            </p>
            <h1 className="mt-3 text-[30px] font-semibold leading-9 text-white">
              Integrated Project Monitoring &amp; Reporting Portal
            </h1>
            <p className="mt-4 text-[13.5px] leading-6 text-[#c3d0dc]">
              Sign in to record daily progress, track physical completion against planned scope and
              generate weekly reports for headquarters and the five divisions of East Central Railway.
            </p>
          </div>
        </div>

        <div className="rounded-[4px] border border-[#2b445c] bg-[#1a3247] px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7d92a6]">
            Demonstration prototype
          </p>
          <p className="mt-1 text-[12px] leading-5 text-[#c3d0dc]">
            All data is synthetic. Use the demonstration accounts on the right with password{" "}
            <code className="rounded-[2px] bg-[#142638] px-1 py-0.5 font-mono text-[11.5px] text-[#9ec6e8]">
              {DEMO_PASSWORD}
            </code>
            .
          </p>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-background px-5 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden">
            <Link href="/" className="text-[13px] font-medium text-primary hover:underline">
              ← Back to landing page
            </Link>
          </div>

          <h2 className="text-[20px] font-semibold">Sign in</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Use a demonstration account or your assigned credentials.
          </p>

          <form
            className="mt-5 space-y-3.5"
            onSubmit={(event) => {
              event.preventDefault();
              void signIn(username.trim(), password);
            }}
          >
            {error ? (
              <div className="rounded-[3px] border border-[#f0c9c4] bg-[#fbeae8] px-3 py-2 text-[12.5px] text-[#8f1d14]">
                {error}
              </div>
            ) : null}

            <div>
              <label htmlFor="username" className="mb-1 block text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
                Username
              </label>
              <input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="e.g. hq.exec"
                className="h-9 w-full rounded-[3px] border border-input bg-white px-3 text-[13.5px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-1 block text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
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

            <Button type="submit" className="h-9 w-full" disabled={busy || !username || !password}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <div className="mt-6 rounded-[4px] border border-border bg-card p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
                Quick demonstration sign-in
              </p>
              <Link href="/portal/dashboard" className="text-[12px] font-medium text-primary hover:underline">
                Continue as guest viewer →
              </Link>
            </div>
            <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.username}
                  type="button"
                  disabled={busy}
                  onClick={() => void signIn(account.username, DEMO_PASSWORD)}
                  className="rounded-[3px] border border-border bg-white px-2.5 py-1.5 text-left hover:border-primary hover:bg-[#f4f8fb] disabled:opacity-60"
                >
                  <span className="block font-mono text-[12px] font-medium text-primary">
                    {account.username}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {account.label} · {account.scope}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <p className="mt-5 text-[11.5px] leading-4 text-muted-foreground">
            Demonstration mode allows read-only browsing without signing in. Write actions (saving
            drafts, submitting reports, editing projects) require an authenticated non-viewer role.
          </p>
        </div>
      </div>
    </div>
  );
}
