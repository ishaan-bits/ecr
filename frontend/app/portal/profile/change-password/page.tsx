"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { PageHeader, Breadcrumbs } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Field, TextInput } from "@/components/shared/Controls";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { session, refresh, logout } = useAuth();

  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const mustChange = Boolean(session?.must_change_password);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!next || next !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    if (next.length < 10) {
      setError("The new password must be at least 10 characters long.");
      return;
    }

    setSaving(true);
    try {
      await api.post("/auth/change-password/", {
        current_password: current,
        new_password: next,
        confirm_password: confirm,
      });
      setSuccess(true);
      await refresh();
      const destination = session?.default_destination ?? "/portal/dashboard";
      router.replace(destination);
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? Array.isArray(err.detail)
            ? err.detail.join(" ")
            : err.detail
          : "Could not update your password. Please try again.";
      setError(detail);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Management Portal", href: "/portal/dashboard" },
              { label: "My Profile", href: "/portal/profile" },
              { label: "Change Password" },
            ]}
          />
        }
        title="Change Password"
        subtitle={
          mustChange
            ? "Your account must set a new password before you can continue"
            : "Update the password for your portal account"
        }
      />

      {mustChange ? (
        <div className="mb-4 flex items-start gap-2 rounded-[4px] border border-[#eeddbb] bg-[#faf1e0] px-3.5 py-2.5 text-[12.5px] text-[#8a5610]">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          <span>
            This is a temporary or reset password. Choose a new one to unlock the full portal.
          </span>
        </div>
      ) : null}

      <Panel>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Current password" htmlFor="current-password">
            <TextInput
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              required
            />
          </Field>
          <Field
            label="New password"
            htmlFor="new-password"
            hint="Minimum 10 characters; avoid names, service numbers and common words."
          >
            <TextInput
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(event) => setNext(event.target.value)}
              required
            />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm-password">
            <TextInput
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
            />
          </Field>

          {error ? (
            <div
              role="alert"
              className="rounded-[4px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
            >
              {error}
            </div>
          ) : null}
          {success ? (
            <div className="rounded-[4px] border border-[#bfe0d1] bg-[#e6f2ed] px-3 py-2 text-[12.5px] text-[#1a5c42]">
              Password updated. Redirecting to your dashboard…
            </div>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving || success}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-primary px-3.5 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              <KeyRound className="size-3.5" />
              {saving ? "Updating…" : "Update password"}
              {!saving ? <ArrowRight className="size-3.5" /> : null}
            </button>
            {!mustChange ? (
              <button
                type="button"
                onClick={() => router.back()}
                className="h-8 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void logout()}
                className="h-8 rounded-[3px] border border-border bg-white px-3 text-[12.5px] font-medium hover:bg-muted"
              >
                Sign out instead
              </button>
            )}
          </div>
        </form>
      </Panel>
    </div>
  );
}
