import { Badge } from "@/components/ui/badge";
import { applicationStatusConfig, toneClasses } from "@/lib/utils/status";

export function ApplicationStatusBadge({ status }: { status: string }) {
  const config = applicationStatusConfig(status);
  return <Badge className={toneClasses(config.tone)}>{config.label}</Badge>;
}
