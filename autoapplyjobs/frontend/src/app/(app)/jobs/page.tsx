import { Suspense } from "react";

import { JobList } from "@/components/jobs/job-list";
import { PageContainer } from "@/components/layout/page-container";
import { Skeleton } from "@/components/shared/loading-state";

export default function JobsPage() {
  return (
    <PageContainer
      title="Find Jobs"
      description="Discover jobs matched to your profile and preferences."
    >
      <Suspense fallback={<Skeleton className="h-[520px]" />}>
        <JobList />
      </Suspense>
    </PageContainer>
  );
}
