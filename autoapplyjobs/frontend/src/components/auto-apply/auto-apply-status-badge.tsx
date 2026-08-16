import type { AutoApplyStatus } from "@/lib/api/types";
import { Badge } from "@/components/ui/badge";
import { autoApplyStatusConfig, toneClasses } from "@/lib/utils/status";

export function AutoApplyStatusBadge({ status }: { status: AutoApplyStatus }) {
  const config = autoApplyStatusConfig[status];
  const Icon = config.icon;
  return (
    <Badge className={toneClasses(config.tone)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {config.label}
    </Badge>
  );
}
