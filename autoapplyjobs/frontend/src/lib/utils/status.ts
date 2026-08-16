import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  HelpCircle,
  PauseCircle,
  RotateCw,
  XCircle,
} from "lucide-react";

export const autoApplyStatusConfig = {
  created: {
    label: "Created",
    tone: "info",
    icon: Clock3,
    description: "CampusPe is preparing this Auto Apply run.",
  },
  queued: {
    label: "Queued",
    tone: "info",
    icon: Clock3,
    description: "CampusPe has accepted your request and will begin shortly.",
  },
  running: {
    label: "Running",
    tone: "info",
    icon: RotateCw,
    description: "CampusPe is checking jobs against your profile.",
  },
  completed: {
    label: "Completed",
    tone: "success",
    icon: CheckCircle2,
    description: "CampusPe finished this Auto Apply run.",
  },
  partial_success: {
    label: "Completed with notes",
    tone: "warning",
    icon: AlertCircle,
    description: "CampusPe completed the run, but some jobs need attention.",
  },
  failed: {
    label: "Failed",
    tone: "danger",
    icon: XCircle,
    description: "CampusPe could not finish this Auto Apply run.",
  },
  cancelled: {
    label: "Cancelled",
    tone: "neutral",
    icon: PauseCircle,
    description: "You stopped this Auto Apply run.",
  },
} as const;

export function applicationStatusConfig(status: string) {
  const normalized = status.toLowerCase();
  if (["submitted", "applied", "selected", "shortlisted"].includes(normalized)) {
    return { label: labelize(status), tone: "success" as const };
  }
  if (["manual_action_required", "needs_review", "requires_login"].includes(normalized)) {
    return { label: normalized === "manual_action_required" ? "Needs action" : labelize(status), tone: "warning" as const };
  }
  if (["failed", "rejected"].includes(normalized)) {
    return { label: labelize(status), tone: "danger" as const };
  }
  if (["queued", "processing", "in_progress"].includes(normalized)) {
    return { label: labelize(status), tone: "info" as const };
  }
  if (["already_applied", "skipped"].includes(normalized)) {
    return { label: labelize(status), tone: "neutral" as const };
  }
  return { label: labelize(status), tone: "neutral" as const, icon: HelpCircle };
}

export function toneClasses(tone: "success" | "warning" | "danger" | "info" | "neutral") {
  return {
    success: "border-emerald-200 bg-emerald-50 text-success",
    warning: "border-amber-200 bg-amber-50 text-warning",
    danger: "border-red-200 bg-red-50 text-danger",
    info: "border-blue-200 bg-blue-50 text-info",
    neutral: "border-slate-200 bg-slate-50 text-slate-600",
  }[tone];
}

function labelize(value: string) {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
