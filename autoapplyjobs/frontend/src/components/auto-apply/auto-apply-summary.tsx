import { AlertTriangle, CheckCircle2, ClipboardCheck, SearchCheck } from "lucide-react";
import Link from "next/link";

import { MetricCard } from "@/components/dashboard/metric-card";
import { Button } from "@/components/ui/button";
import type { AutoApplySummary } from "@/lib/api/types";

export function AutoApplySummaryGrid({ summary }: { summary: AutoApplySummary }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={SearchCheck} label="Jobs checked" value={summary.jobs_checked} />
        <MetricCard icon={ClipboardCheck} label="Eligible jobs" value={summary.eligible_jobs} />
        <MetricCard icon={CheckCircle2} label="Applications submitted" value={summary.submitted} />
        <MetricCard icon={AlertTriangle} label="Need action" value={summary.manual_action_required + summary.needs_review} />
      </div>
      <Button asChild variant="secondary">
        <Link href="/applications">View applications</Link>
      </Button>
    </div>
  );
}
