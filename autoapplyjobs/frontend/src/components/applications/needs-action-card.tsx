import { AlertCircle, ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Application } from "@/lib/api/types";
import { safeExternalUrl } from "@/lib/utils";

export function NeedsActionCard({ application }: { application: Application }) {
  const needsAction = ["manual_action_required", "needs_review"].includes(
    application.status,
  );
  if (!needsAction) return null;

  const url = safeExternalUrl(application.job_url);
  return (
    <Card className="border-amber-200 bg-amber-50 p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
        <div>
          <h2 className="font-semibold text-foreground">Action required</h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            This employer requires an additional step before your application can
            continue. CampusPe has not marked this job as submitted unless the
            backend confirms it.
          </p>
          {application.failure_reason && (
            <p className="mt-2 text-sm text-warning">{application.failure_reason}</p>
          )}
          {url && (
            <Button asChild className="mt-4" variant="secondary">
              <a href={url} target="_blank" rel="noreferrer noopener">
                Continue application <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
