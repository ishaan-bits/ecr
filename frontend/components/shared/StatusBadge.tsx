import * as React from "react";
import { cn } from "cn";

type Tone = "neutral" | "info" | "success" | "warning" | "critical" | "muted";

const textClasses: Record<Tone, string> = {
  neutral: "text-[#495869]",
  info: "text-[#245f93]",
  success: "text-[#18794e]",
  warning: "text-[#996515]",
  critical: "text-[#b42318]",
  muted: "text-muted-foreground",
};

const dotClasses: Record<Tone, string> = {
  neutral: "bg-[#9aa6b2]",
  info: "bg-[#245f93]",
  success: "bg-[#18794e]",
  warning: "bg-[#d9a441]",
  critical: "bg-[#b42318]",
  muted: "bg-[#c2cad3]",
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
          "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-[#18794e]",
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
          "inline-flex items-center whitespace-nowrap text-[13px] font-medium text-[#996515]",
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
        "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-[#b42318]",
        className,
      )}
    >
      {days} day{days === 1 ? "" : "s"} overdue
    </span>
  );
}
