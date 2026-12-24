import * as React from "react";
import { cn } from "cn";

type Tone = "neutral" | "info" | "success" | "warning" | "critical" | "muted";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-[#eef1f4] text-[#3d4b59] border-[#dde3e9]",
  info: "bg-[#e8eef4] text-[#1c4f7a] border-[#c7d7e6]",
  success: "bg-[#e6f2ed] text-[#1a5c42] border-[#bfe0d1]",
  warning: "bg-[#faf1e0] text-[#8a5610] border-[#eeddbb]",
  critical: "bg-[#fbeae8] text-[#8f1d14] border-[#f0c9c4]",
  muted: "bg-transparent text-muted-foreground border-transparent",
};

const dotClasses: Record<Tone, string> = {
  neutral: "bg-[#7b8794]",
  info: "bg-[#245b89]",
  success: "bg-[#237a57]",
  warning: "bg-[#a66a15]",
  critical: "bg-[#b42318]",
  muted: "bg-[#aab4be]",
};

const STATUS_TONES: Record<string, { tone: Tone; label: string }> = {
  // projects
  planned: { tone: "neutral", label: "Planned" },
  in_progress: { tone: "info", label: "In Progress" },
  on_hold: { tone: "warning", label: "On Hold" },
  completed: { tone: "success", label: "Completed" },
  cancelled: { tone: "muted", label: "Cancelled" },
  // activities
  not_started: { tone: "neutral", label: "Not Started" },
  // reports
  draft: { tone: "neutral", label: "Draft" },
  submitted: { tone: "info", label: "Submitted" },
  reviewed: { tone: "success", label: "Verified" },
  approved: { tone: "success", label: "Approved" },
  active: { tone: "success", label: "Active" },
  inactive: { tone: "muted", label: "Inactive" },
  returned: { tone: "warning", label: "Returned" },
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
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-1.5 py-0.5 text-[11.5px] font-medium leading-5",
        toneClasses[config.tone],
        className,
      )}
    >
      {showDot ? (
        <span className={cn("size-1.5 shrink-0 rounded-full", dotClasses[config.tone])} aria-hidden />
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
          "inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] border border-[#bfe0d1] bg-[#e6f2ed] px-1.5 py-0.5 text-[11.5px] font-medium text-[#1a5c42]",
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
          "inline-flex items-center whitespace-nowrap rounded-[3px] border border-[#eeddbb] bg-[#faf1e0] px-1.5 py-0.5 text-[11.5px] font-medium text-[#8a5610]",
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
        "inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] border border-[#f0c9c4] bg-[#fbeae8] px-1.5 py-0.5 text-[11.5px] font-medium text-[#8f1d14]",
        className,
      )}
    >
      {days} day{days === 1 ? "" : "s"} overdue
    </span>
  );
}
