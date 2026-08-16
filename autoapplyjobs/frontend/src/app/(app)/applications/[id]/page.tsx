"use client";

import { ExternalLink } from "lucide-react";
import { useParams } from "next/navigation";

import { ApplicationStatusBadge } from "@/components/applications/application-status-badge";
import { ApplicationTimeline } from "@/components/applications/application-timeline";
import { NeedsActionCard } from "@/components/applications/needs-action-card";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { humanizeAPIError } from "@/lib/api/errors";
import { useApplication } from "@/lib/api/hooks";
import { formatDate, safeExternalUrl } from "@/lib/utils";

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const query = useApplication(params.id);

  if (query.isLoading) return <Skeleton className="h-[520px]" />;
  if (query.isError) {
    return (
      <ErrorState
        description={humanizeAPIError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) return null;

  const application = query.data;
  const jobUrl = safeExternalUrl(application.job_url);

  return (
    <PageContainer
      title={application.title ?? "Application"}
      description={application.company_name ?? "Company unavailable"}
      action={<ApplicationStatusBadge status={application.status} />}
    >
      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-5">
          <NeedsActionCard application={application} />
          <Card>
            <CardContent className="grid gap-4 pt-5 sm:grid-cols-2">
              <Detail label="Company" value={application.company_name} />
              <Detail label="Source" value={application.source_platform} />
              <Detail label="Application method" value={application.application_method} />
              <Detail label="Match score" value={application.match_score?.toString()} />
              <Detail
                label="Submitted"
                value={application.submitted ? "Yes" : "Not confirmed"}
              />
              <Detail
                label="Date"
                value={formatDate(application.submitted_at ?? application.created_at)}
              />
            </CardContent>
          </Card>
          {application.failure_reason && (
            <Card className="border-red-100 bg-red-50 p-5">
              <h2 className="font-semibold text-foreground">What happened</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                {application.failure_reason}
              </p>
            </Card>
          )}
        </div>
        <div className="space-y-5">
          <ApplicationTimeline application={application} />
          {jobUrl && (
            <Button asChild className="w-full" variant="secondary">
              <a href={jobUrl} target="_blank" rel="noreferrer noopener">
                Open job page <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{value || "Not available"}</p>
    </div>
  );
}
