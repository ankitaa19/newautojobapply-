import { Suspense } from "react";

import { ApplicationList } from "@/components/applications/application-list";
import { PageContainer } from "@/components/layout/page-container";
import { Skeleton } from "@/components/shared/loading-state";

export default function ApplicationsPage() {
  return (
    <PageContainer
      title="Applications"
      description="Track where CampusPe applied, what needs attention, and what could not be submitted."
    >
      <Suspense fallback={<Skeleton className="h-96" />}>
        <ApplicationList />
      </Suspense>
    </PageContainer>
  );
}
