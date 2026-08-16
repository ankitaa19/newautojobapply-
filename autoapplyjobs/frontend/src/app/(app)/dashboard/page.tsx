"use client";

import { AlertTriangle, BriefcaseBusiness, CheckCircle2, SearchCheck } from "lucide-react";

import { AutoApplyStatusCard } from "@/components/dashboard/auto-apply-status-card";
import { MetricCard } from "@/components/dashboard/metric-card";
import { RecentApplications } from "@/components/dashboard/recent-applications";
import { PageContainer } from "@/components/layout/page-container";
import { ProfileReadinessCard } from "@/components/profile/profile-readiness-card";
import { CardGridSkeleton } from "@/components/shared/loading-state";
import {
  useActiveRequestId,
  useApplications,
  useAutoApplyRequest,
  useAutoApplySettings,
} from "@/lib/api/hooks";
import { useAuth } from "@/providers/auth-provider";

export default function DashboardPage() {
  const { user } = useAuth();
  const settings = useAutoApplySettings();
  const applications = useApplications({ page: 1, limit: 5 });
  const [requestId] = useActiveRequestId();
  const request = useAutoApplyRequest(requestId);
  const firstName =
    (user?.user_metadata?.full_name as string | undefined)?.split(" ")[0] ??
    user?.email?.split("@")[0] ??
    "Student";

  const applicationItems = applications.data?.applications ?? [];
  // TODO: Replace recent-page counts with a backend dashboard-summary endpoint
  // when one exists. The current backend only exposes paginated applications.
  const metrics = {
    latestMatched: request.data?.summary?.above_threshold ?? "—",
    submitted: applicationItems.filter((item) => item.submitted || item.status === "submitted").length,
    action: applicationItems.filter((item) => ["manual_action_required", "needs_review"].includes(item.status)).length,
    responses: applicationItems.filter((item) => ["shortlisted", "interview", "selected"].includes(item.status)).length,
  };

  return (
    <PageContainer
      title={`Good ${greeting()}, ${firstName}`}
      description="Here's what CampusPe is doing for your job search."
    >
      <AutoApplyStatusCard settings={settings.data} request={request.data} />
      {settings.isLoading || applications.isLoading ? (
        <CardGridSkeleton />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard icon={SearchCheck} label="Latest run matches" value={metrics.latestMatched} hint="From the last known Auto Apply request" />
          <MetricCard icon={CheckCircle2} label="Recent submitted" value={metrics.submitted} hint="From the latest applications page" />
          <MetricCard icon={AlertTriangle} label="Recent needs action" value={metrics.action} hint="From the latest applications page" />
          <MetricCard icon={BriefcaseBusiness} label="Recent responses" value={metrics.responses} hint="From the latest applications page" />
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <RecentApplications applications={applicationItems} />
        <ProfileReadinessCard settings={settings.data} />
      </div>
    </PageContainer>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}
