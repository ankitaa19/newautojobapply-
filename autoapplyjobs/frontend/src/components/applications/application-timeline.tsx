import { CheckCircle2, CircleDashed } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Application } from "@/lib/api/types";

export function ApplicationTimeline({ application }: { application: Application }) {
  const submitted = application.submitted || application.status === "submitted";
  const failed = application.status === "failed";
  const needsAction = ["manual_action_required", "needs_review"].includes(
    application.status,
  );
  const stages = [
    { label: "Matched", done: true },
    { label: "Eligibility checked", done: true },
    { label: needsAction ? "Student action required" : "Application started", done: submitted || needsAction || failed },
    { label: submitted ? "Submitted" : failed ? "Could not submit" : "Awaiting result", done: submitted || failed },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Application timeline</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {stages.map((stage) => (
          <div key={stage.label} className="flex items-center gap-3">
            {stage.done ? (
              <CheckCircle2 className="h-5 w-5 text-success" />
            ) : (
              <CircleDashed className="h-5 w-5 text-muted" />
            )}
            <span className="text-sm text-foreground">{stage.label}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
