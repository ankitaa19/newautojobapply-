import { ExternalLink } from "lucide-react";
import Link from "next/link";

import { ApplicationStatusBadge } from "./application-status-badge";
import type { Application } from "@/lib/api/types";
import { formatDate, initials, safeExternalUrl } from "@/lib/utils";

export function ApplicationRow({ application }: { application: Application }) {
  const jobUrl = safeExternalUrl(application.job_url);
  return (
    <div className="grid gap-3 border-b border-border px-4 py-4 last:border-b-0 md:grid-cols-[1.8fr_1fr_1fr_0.8fr_auto] md:items-center">
      <Link
        href={`/applications/${application.application_key}`}
        className="flex min-w-0 items-center gap-3"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-semibold text-primary">
          {initials(application.company_name, "J")}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">
            {application.title ?? "Untitled role"}
          </span>
          <span className="block truncate text-xs text-muted">
            {application.company_name ?? "Unknown company"}
          </span>
        </span>
      </Link>
      <span className="text-sm text-muted">{application.source_platform ?? "Source unavailable"}</span>
      <span className="text-sm text-muted">{formatDate(application.submitted_at ?? application.created_at)}</span>
      <ApplicationStatusBadge status={application.status} />
      {jobUrl ? (
        <a
          href={jobUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-sm font-medium text-primary"
        >
          Job <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : (
        <span className="text-sm text-muted">No link</span>
      )}
    </div>
  );
}
