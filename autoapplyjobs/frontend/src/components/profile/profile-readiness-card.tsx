import { CheckCircle2, CircleDashed, Info } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AutoApplySettings } from "@/lib/api/types";

export function ProfileReadinessCard({ settings }: { settings?: AutoApplySettings }) {
  const checks = [
    {
      label: "Auto Apply enabled",
      complete: Boolean(settings?.enabled),
      supported: true,
    },
    {
      label: "Job preferences",
      complete: Boolean(
        settings &&
          settings.preferred_locations.length > 0 &&
          settings.employment_types.length > 0,
      ),
      supported: true,
    },
    {
      label: "Resume and profile",
      complete: false,
      supported: false,
    },
  ];
  const supported = checks.filter((check) => check.supported);
  const complete = supported.filter((check) => check.complete).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Auto Apply setup</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold text-foreground">
          {complete} of {supported.length} available checks complete
        </p>
        <p className="mt-2 text-sm leading-6 text-muted">
          Resume/profile readiness will appear here when profile data is available.
        </p>
        <div className="mt-5 space-y-3">
          {checks.map((check) => (
            <div key={check.label} className="flex items-center justify-between gap-3">
              <span className="text-sm text-foreground">{check.label}</span>
              {check.supported ? (
                check.complete ? (
                  <span className="inline-flex items-center gap-1 text-sm text-success">
                    <CheckCircle2 className="h-4 w-4" /> Complete
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-sm text-warning">
                    <CircleDashed className="h-4 w-4" /> Missing
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1 text-sm text-muted">
                  <Info className="h-4 w-4" /> Not exposed
                </span>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
