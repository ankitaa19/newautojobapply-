"use client";

import { BriefcaseBusiness } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { ApplicationFilters } from "./application-filters";
import { ApplicationRow } from "./application-row";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useApplications } from "@/lib/api/hooks";

export function ApplicationList() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const page = Number(searchParams.get("page") ?? 1);
  const filters = {
    status: searchParams.get("status") ?? undefined,
    company: searchParams.get("company") ?? undefined,
    page,
    limit: 20,
  };
  const query = useApplications(filters);

  function setPage(nextPage: number) {
    const params = new URLSearchParams(searchParams);
    params.set("page", String(nextPage));
    router.push(`${pathname}?${params.toString()}`);
  }

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <ApplicationFilters />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        description="Something went wrong while loading your applications."
        onRetry={() => void query.refetch()}
      />
    );
  }

  const applications = query.data?.applications ?? [];
  const pagination = query.data?.pagination;

  return (
    <div className="space-y-4">
      <ApplicationFilters />
      {applications.length === 0 ? (
        <EmptyState
          icon={BriefcaseBusiness}
          title="No applications yet"
          description="Once Auto Apply starts submitting suitable jobs, they'll appear here."
          action={{ label: "Start Auto Apply", href: "/auto-apply" }}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden border-b border-border bg-surface-secondary px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted md:grid md:grid-cols-[1.8fr_1fr_1fr_0.8fr_auto]">
            <span>Role</span>
            <span>Source</span>
            <span>Date</span>
            <span>Status</span>
            <span>Link</span>
          </div>
          {applications.map((application) => (
            <ApplicationRow
              key={application.application_key}
              application={application}
            />
          ))}
        </Card>
      )}
      {pagination && pagination.total > pagination.limit && (
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            disabled={pagination.page <= 1}
            onClick={() => setPage(pagination.page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted">Page {pagination.page}</span>
          <Button
            variant="secondary"
            disabled={pagination.page * pagination.limit >= pagination.total}
            onClick={() => setPage(pagination.page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
