"use client";

import { BriefcaseBusiness } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { JobCard } from "./job-card";
import { JobFilters } from "./job-filters";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { humanizeAPIError } from "@/lib/api/errors";
import { useJobs } from "@/lib/api/hooks";
import type { JobFilters as JobFilterValues } from "@/lib/api/types";

export function JobList() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const page = Number(searchParams.get("page") ?? 1);
  const filters = useMemo<JobFilterValues>(
    () => ({
      search: searchParams.get("search") ?? undefined,
      location: searchParams.get("location") ?? undefined,
      employment_type: searchParams.get("employment_type") ?? undefined,
      remote_status: searchParams.get("remote_status") ?? undefined,
      page,
      limit: 20,
      sort: "newest",
    }),
    [page, searchParams],
  );
  const query = useJobs(filters);

  function setPage(nextPage: number) {
    const params = new URLSearchParams(searchParams);
    params.set("page", String(nextPage));
    router.push(`${pathname}?${params.toString()}`);
  }

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <JobFilters />
        <Skeleton className="h-[520px]" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="space-y-4">
        <JobFilters />
        <ErrorState
          description={humanizeAPIError(query.error)}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const jobs = query.data?.jobs ?? [];
  const pagination = query.data?.pagination;

  return (
    <div className="space-y-4">
      <JobFilters />
      {jobs.length === 0 ? (
        <EmptyState
          icon={BriefcaseBusiness}
          title="No jobs found"
          description="No jobs found right now. Try adjusting your preferences or filters."
        />
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      )}
      {pagination && pagination.total_pages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            disabled={!pagination.has_previous}
            onClick={() => setPage(pagination.page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted">
            Page {pagination.page} of {pagination.total_pages}
          </span>
          <Button
            variant="secondary"
            disabled={!pagination.has_next}
            onClick={() => setPage(pagination.page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
