import type { JobDetail, JobListItem } from "@/lib/api/types";

export function formatLocation(job: Pick<JobListItem, "location" | "city" | "state" | "country">) {
  if (job.location) return job.location;
  const parts = [job.city, job.state, job.country].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function formatSalary(
  job: Pick<JobListItem, "salary_min" | "salary_max" | "currency" | "salary_period">,
) {
  const currency = job.currency ? `${job.currency} ` : "";
  const period = job.salary_period ? ` / ${job.salary_period}` : "";
  if (job.salary_min !== null && job.salary_max !== null) {
    return `${currency}${formatNumber(job.salary_min)} - ${formatNumber(job.salary_max)}${period}`;
  }
  if (job.salary_min !== null) return `${currency}${formatNumber(job.salary_min)}+${period}`;
  if (job.salary_max !== null) return `Up to ${currency}${formatNumber(job.salary_max)}${period}`;
  return null;
}

export function formatExperience(
  job: Pick<JobListItem, "experience_min" | "experience_max">,
) {
  if (job.experience_min !== null && job.experience_max !== null) {
    return `${formatNumber(job.experience_min)} - ${formatNumber(job.experience_max)} years`;
  }
  if (job.experience_min !== null) return `${formatNumber(job.experience_min)}+ years`;
  if (job.experience_max !== null) return `Up to ${formatNumber(job.experience_max)} years`;
  return null;
}

export function formatJobType(value?: string | null) {
  if (!value) return null;
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatBlocker(value: boolean | null) {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "Unknown";
}

export function hasApplyLink(job: Pick<JobListItem | JobDetail, "job_url" | "apply_supported" | "campuspe_direct">) {
  return Boolean(job.job_url && (job.apply_supported || job.campuspe_direct));
}

function formatNumber(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}
