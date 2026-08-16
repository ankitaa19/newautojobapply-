import { BriefcaseBusiness } from "lucide-react";
import Link from "next/link";

import { ApplicationStatusBadge } from "@/components/applications/application-status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Application } from "@/lib/api/types";
import { formatDate, initials } from "@/lib/utils";

export function RecentApplications({ applications }: { applications: Application[] }) {
  if (applications.length === 0) {
    return (
      <EmptyState
        icon={BriefcaseBusiness}
        title="No applications yet"
        description="Once Auto Apply starts submitting suitable jobs, they'll appear here."
        action={{ label: "Go to Auto Apply", href: "/auto-apply" }}
      />
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Recent applications</CardTitle>
        <Link className="text-sm font-medium text-primary" href="/applications">
          View all
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        {applications.slice(0, 5).map((application) => (
          <Link
            href={`/applications/${application.application_key}`}
            key={application.application_key}
            className="flex items-center gap-3 rounded-2xl border border-border bg-white p-3 transition-colors hover:bg-surface-secondary"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-semibold text-primary">
              {initials(application.company_name, "J")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                {application.title ?? "Untitled role"}
              </span>
              <span className="block truncate text-xs text-muted">
                {application.company_name ?? "Unknown company"} ·{" "}
                {formatDate(application.submitted_at ?? application.created_at)}
              </span>
            </span>
            <ApplicationStatusBadge status={application.status} />
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
