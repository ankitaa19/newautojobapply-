"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import {
  formatBlocker,
  formatExperience,
  formatJobType,
  formatLocation,
  formatSalary,
  hasApplyLink,
} from "@/components/jobs/job-format";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { humanizeAPIError } from "@/lib/api/errors";
import { useJob } from "@/lib/api/hooks";
import { formatDate, safeExternalUrl } from "@/lib/utils";

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const query = useJob(params.id);

  if (query.isLoading) return <Skeleton className="h-[620px]" />;
  if (query.isError) {
    return (
      <ErrorState
        description={humanizeAPIError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) return null;

  const job = query.data;
  const jobUrl = safeExternalUrl(job.job_url);
  const location = formatLocation(job);
  const salary = job.salary ?? formatSalary(job);
  const experience = formatExperience(job);

  return (
    <PageContainer
      title={job.title ?? "Job"}
      description={job.company_name ?? "Company unavailable"}
      action={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary">
            <Link href="/jobs">Back to jobs</Link>
          </Button>
          {jobUrl && hasApplyLink(job) && (
            <Button asChild>
              <a href={jobUrl} target="_blank" rel="noreferrer noopener">
                Apply <ArrowUpRight className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      }
    >
      <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="space-y-5">
          <Card>
            <CardContent className="space-y-5 pt-5">
              <div className="flex flex-wrap gap-2">
                {job.remote_status && (
                  <Badge className="border-blue-200 bg-blue-50 text-primary">
                    {formatJobType(job.remote_status)}
                  </Badge>
                )}
                {job.employment_type && (
                  <Badge className="border-slate-200 bg-slate-50 text-slate-700">
                    {formatJobType(job.employment_type)}
                  </Badge>
                )}
                {job.match_score !== undefined && job.match_score !== null && (
                  <Badge className="border-emerald-200 bg-emerald-50 text-success">
                    {job.match_score}% match
                  </Badge>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Detail label="Location" value={location} />
                <Detail label="Source" value={job.source_platform} />
                <Detail label="Salary" value={salary} />
                <Detail label="Experience" value={experience} />
                <Detail label="Posted" value={formatDate(job.posted_at)} />
                <Detail label="Expires" value={formatDate(job.expires_at)} />
              </div>
              {job.skills && job.skills.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Skills</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {job.skills.map((skill) => (
                      <Badge key={skill} className="border-border bg-surface-secondary text-muted">
                        {skill}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <TextSection title="Description" value={job.description} />
          <TextSection title="Responsibilities" value={job.responsibilities} />
          <TextSection title="Requirements" value={job.requirements} />
        </div>

        <div className="space-y-5">
          <Card>
            <CardContent className="grid gap-4 pt-5">
              <Detail label="Role category" value={job.role_category} />
              <Detail label="Department" value={job.department} />
              <Detail label="Team" value={job.team} />
              <Detail label="Category" value={job.category} />
              <Detail label="Education" value={job.education?.join(", ")} />
              <Detail label="Eligible courses" value={job.eligible_courses?.join(", ")} />
              <Detail label="Eligible branches" value={job.eligible_branches?.join(", ")} />
              <Detail label="Graduation years" value={job.graduation_years?.join(", ")} />
              <Detail label="Minimum CGPA" value={job.minimum_cgpa?.toString()} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="grid gap-4 pt-5">
              <Detail label="Apply supported" value={job.apply_supported ? "Yes" : "No"} />
              <Detail label="CampusPe direct" value={job.campuspe_direct ? "Yes" : "No"} />
              <Detail label="Requires login" value={formatBlocker(job.requires_login)} />
              <Detail label="Requires MFA" value={formatBlocker(job.requires_mfa)} />
              <Detail label="Captcha" value={formatBlocker(job.has_captcha)} />
              <Detail label="Assessment" value={formatBlocker(job.has_assessment)} />
              <Detail label="Blocker check" value={job.blocker_check_status} />
              <Detail label="Quality score" value={job.quality_score?.toString()} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="grid gap-4 pt-5">
              <Detail label="Source name" value={job.source_name} />
              <Detail label="Source job id" value={job.source_job_id} />
              <Detail label="First seen" value={formatDate(job.first_seen_at)} />
              <Detail label="Last seen" value={formatDate(job.last_seen_at)} />
              <Detail label="Enrichment" value={job.enrichment_status} />
              <Detail label="Normalization" value={job.normalization_version} />
              {jobUrl ? (
                <Button asChild variant="secondary">
                  <a href={jobUrl} target="_blank" rel="noreferrer noopener">
                    Open original job <ArrowUpRight className="h-4 w-4" />
                  </a>
                </Button>
              ) : (
                <p className="text-sm text-muted">Original job URL is not available.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase text-muted">{label}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{value || "Not available"}</p>
    </div>
  );
}

function TextSection({ title, value }: { title: string; value?: string | null }) {
  if (!value) return null;
  return (
    <Card>
      <CardContent className="pt-5">
        <h2 className="font-semibold text-foreground">{title}</h2>
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted">{value}</p>
      </CardContent>
    </Card>
  );
}
