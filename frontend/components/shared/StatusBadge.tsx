import * as React from "react";
import { cn } from "cn";

type Tone = "neutral" | "info" | "success" | "warning" | "critical" | "muted";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-[#f1f4f7] text-[#526174] border-[#e1e6ec]",
  info: "bg-[#eff6fc] text-[#245f93] border-[#cfdff0]",
  success: "bg-[#edf8f1] text-[#18794e] border-[#c9e7d5]",
  warning: "bg-[#fff7e6] text-[#996515] border-[#f0e0b8]",
  critical: "bg-[#fef1f0] text-[#b42318] border-[#f4cdc9]",
  muted: "bg-transparent text-muted-foreground border-transparent",
};

const dotClasses: Record<Tone, string> = {
  neutral: "bg-[#68778a]",
  info: "bg-[#245f93]",
  success: "bg-[#18794e]",
  warning: "bg-[#996515]",
  critical: "bg-[#b42318]",
  muted: "bg-[#9aa6b2]",
};

const STATUS_TONES: Record<string, { tone: Tone; label: string }> = {
  // projects
  planned: { tone: "neutral", label: "Planned" },
  in_progress: { tone: "info", label: "In progress" },
  on_hold: { tone: "warning", label: "On hold" },
  completed: { tone: "success", label: "Completed" },
  cancelled: { tone: "muted", label: "Cancelled" },
  // activities
  not_started: { tone: "neutral", label: "Not started" },
  // reports
  draft: { tone: "neutral", label: "Draft" },
  submitted: { tone: "info", label: "Submitted" },
  reviewed: { tone: "success", label: "Verified" },
  approved: { tone: "success", label: "Approved" },
  active: { tone: "success", label: "Active" },
  inactive: { tone: "muted", label: "Inactive" },
  returned: { tone: "warning", label: "Returned" },
  awaiting_review: { tone: "warning", label: "Awaiting review" },
  expired: { tone: "muted", label: "Expired" },
  // priorities
  low: { tone: "muted", label: "Low" },
  medium: { tone: "neutral", label: "Medium" },
  high: { tone: "warning", label: "High" },
  critical: { tone: "critical", label: "Critical" },
};

export function statusTone(status: string): { tone: Tone; label: string } {
  return STATUS_TONES[status] ?? { tone: "neutral", label: status };
}

interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
  showDot?: boolean;
}

export function StatusBadge({
  status,
  label,
  className,
  showDot = true,
}: StatusBadgeProps) {
  const config = statusTone(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium leading-5",
        toneClasses[config.tone],
        className,
      )}
    >
      {showDot ? (
        <span
          className={cn("size-1.5 shrink-0 rounded-full", dotClasses[config.tone])}
          aria-hidden
        />
      ) : null}
      {label ?? config.label}
    </span>
  );
}

export function DelayBadge({
  days,
  className,
}: {
  days: number;
  className?: string;
}) {
  if (days < 0) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#c9e7d5] bg-[#edf8f1] px-2 py-0.5 text-[12px] font-medium text-[#18794e]",
          className,
        )}
      >
        {Math.abs(days)} days left
      </span>
    );
  }
  if (days === 0) {
    return (
      <span
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-md border border-[#f0e0b8] bg-[#fff7e6] px-2 py-0.5 text-[12px] font-medium text-[#996515]",
          className,
        )}
      >
        Due today
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#f4cdc9] bg-[#fef1f0] px-2 py-0.5 text-[12px] font-medium text-[#b42318]",
        className,
      )}
    >
      {days} day{days === 1 ? "" : "s"} overdue
    </span>
  );
}
