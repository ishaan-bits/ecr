"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Field, TextInput } from "@/components/shared/Controls";
import { Button } from "@/components/ui/button";

function PasswordToggle({
  show,
  onToggle,
  label,
}: {
  show: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={show ? `Hide ${label}` : `Show ${label}`}
      className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#68778a] transition-colors duration-150 hover:bg-muted hover:text-foreground"
      tabIndex={-1}
    >
      {show ? (
        <EyeOff className="size-4" strokeWidth={1.75} />
      ) : (
        <Eye className="size-4" strokeWidth={1.75} />
      )}
    </button>
  );
}

export default function ChangePasswordPage() {
  const router = useRouter();
  const { session, refresh, logout } = useAuth();

  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [showNext, setShowNext] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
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
    <div className="mx-auto max-w-[440px]">
      <PageHeader
        title="Change password"
        subtitle={
          mustChange
            ? "Your account must set a new password before you can continue"
            : "Update the password for your portal account"
        }
      />

      {mustChange ? (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-[#f0e0b8] bg-[#fff6e5] px-3.5 py-2.5 text-[12.5px] text-[#a66b12]">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          <span>
            This is a temporary or reset password. Choose a new one to unlock the full portal.
          </span>
        </div>
      ) : null}

      <Panel>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Current password" htmlFor="current-password" required>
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
            required
          >
            <div className="relative">
              <TextInput
                id="new-password"
                type={showNext ? "text" : "password"}
                autoComplete="new-password"
                className="pr-10"
                value={next}
                onChange={(event) => setNext(event.target.value)}
                required
              />
              <PasswordToggle
                show={showNext}
                onToggle={() => setShowNext((prev) => !prev)}
                label="new password"
              />
            </div>
          </Field>
          <Field label="Confirm new password" htmlFor="confirm-password" required>
            <div className="relative">
              <TextInput
                id="confirm-password"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                className="pr-10"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
              />
              <PasswordToggle
                show={showConfirm}
                onToggle={() => setShowConfirm((prev) => !prev)}
                label="new password"
              />
            </div>
          </Field>

          {error ? (
            <div
              role="alert"
              className="rounded-md border border-[#f4cdc9] bg-[#fdeff0] px-3 py-2 text-[12.5px] text-[#c43d43]"
            >
              {error}
            </div>
          ) : null}
          {success ? (
            <div className="rounded-md border border-[#c9e7d5] bg-[#eaf7f0] px-3 py-2 text-[12.5px] text-[#16805b]">
              Password updated. Redirecting to your dashboard…
            </div>
          ) : null}

          <div className="space-y-2 pt-1">
            <Button type="submit" className="w-full" disabled={saving || success}>
              <KeyRound className="size-3.5" />
              {saving ? "Updating…" : "Update password"}
            </Button>
            {!mustChange ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => router.back()}
              >
                Cancel
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => void logout()}
              >
                Sign out instead
              </Button>
            )}
          </div>
        </form>
      </Panel>
    </div>
  );
}
