import { Loader2 } from "lucide-react";

import { AutoApplyStatusBadge } from "./auto-apply-status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AutoApplyRequest } from "@/lib/api/types";
import { autoApplyStatusConfig } from "@/lib/utils/status";

export function AutoApplyProgress({ request }: { request: AutoApplyRequest }) {
  const config = autoApplyStatusConfig[request.status];
  const running = ["created", "queued", "running"].includes(request.status);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle>{running ? "Auto Apply is running" : "Latest run"}</CardTitle>
        <AutoApplyStatusBadge status={request.status} />
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-3">
          {running && <Loader2 className="mt-0.5 h-5 w-5 animate-spin text-primary" />}
          <div>
            <p className="text-sm font-medium text-foreground">{config.description}</p>
            <p className="mt-1 text-sm text-muted">
              Request ID: <span className="font-mono">{request.request_id}</span>
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
