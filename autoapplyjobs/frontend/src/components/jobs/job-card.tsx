import { ArrowUpRight, Building2, MapPin } from "lucide-react";
import Link from "next/link";

import {
  formatExperience,
  formatJobType,
  formatLocation,
  formatSalary,
  hasApplyLink,
} from "./job-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { JobListItem } from "@/lib/api/types";
import { formatDate, safeExternalUrl } from "@/lib/utils";

export function JobCard({ job }: { job: JobListItem }) {
  const jobUrl = safeExternalUrl(job.job_url);
  const location = formatLocation(job);
  const salary = formatSalary(job);
  const experience = formatExperience(job);
  const remoteStatus = formatJobType(job.remote_status);
  const employmentType = formatJobType(job.employment_type);

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {remoteStatus && <Badge className="border-blue-200 bg-blue-50 text-primary">{remoteStatus}</Badge>}
            {employmentType && <Badge className="border-slate-200 bg-slate-50 text-slate-700">{employmentType}</Badge>}
            {job.match_score !== undefined && job.match_score !== null && (
              <Badge className="border-emerald-200 bg-emerald-50 text-success">
                {job.match_score}% match
              </Badge>
            )}
          </div>
          <h2 className="mt-3 text-lg font-semibold text-foreground">
            {job.title ?? "Untitled role"}
          </h2>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-4 w-4" />
              {job.company_name ?? "Company unavailable"}
            </span>
            {location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4" />
                {location}
              </span>
            )}
          </div>
          {job.description_excerpt && (
            <p className="mt-3 line-clamp-2 text-sm leading-6 text-muted">
              {job.description_excerpt}
            </p>
          )}
          <div className="mt-4 grid gap-2 text-sm text-muted sm:grid-cols-2 xl:grid-cols-4">
            <Info label="Salary" value={salary} />
            <Info label="Experience" value={experience} />
            <Info label="Source" value={job.source_platform} />
            <Info label="Posted" value={formatDate(job.posted_at)} />
          </div>
          {job.skills && job.skills.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {job.skills.slice(0, 8).map((skill) => (
                <Badge key={skill} className="border-border bg-surface-secondary text-muted">
                  {skill}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
          <Button asChild variant="secondary">
            <Link href={`/jobs/${job.id}`}>View Job</Link>
          </Button>
          {jobUrl && hasApplyLink(job) && (
            <Button asChild>
              <a href={jobUrl} target="_blank" rel="noreferrer noopener">
                Apply <ArrowUpRight className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase text-muted">{label}</p>
      <p className="mt-1 font-medium text-foreground">{value || "Not available"}</p>
    </div>
  );
}
