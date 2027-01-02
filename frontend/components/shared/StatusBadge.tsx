import * as React from "react";
import { cn } from "cn";

type Tone = "neutral" | "info" | "success" | "warning" | "critical" | "muted";

const textClasses: Record<Tone, string> = {
  neutral: "text-[#53657a]",
  info: "text-[#2563a6]",
  success: "text-[#16805b]",
  warning: "text-[#a66b12]",
  critical: "text-[#c43d43]",
  muted: "text-muted-foreground",
};

const dotClasses: Record<Tone, string> = {
  neutral: "bg-[#718096]",
  info: "bg-[#2563a6]",
  success: "bg-[#16805b]",
  warning: "bg-[#d99a32]",
  critical: "bg-[#c43d43]",
  muted: "bg-[#a3b3c6]",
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
  submitted: { tone: "info", label: "Pending review" },
  reviewed: { tone: "success", label: "Verified" },
  approved: { tone: "success", label: "Verified" },
  active: { tone: "success", label: "Active" },
  inactive: { tone: "muted", label: "Inactive" },
  returned: { tone: "warning", label: "Returned for correction" },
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

/**
 * Calm status presentation: a small colour dot plus plain text.
 * Never a saturated chip — colour is secondary to the label.
 */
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
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] leading-5",
        textClasses[config.tone],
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
          "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-[#16805b]",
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
          "inline-flex items-center whitespace-nowrap text-[13px] font-medium text-[#a66b12]",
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
          "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-[#c43d43]",
        className,
      )}
    >
      {days} day{days === 1 ? "" : "s"} overdue
    </span>
  );
}
