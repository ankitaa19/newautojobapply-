"use client";

import { ProfileReadinessCard } from "./profile-readiness-card";
import { Skeleton } from "@/components/shared/loading-state";
import { useAutoApplySettings } from "@/lib/api/hooks";

export function SettingsReadinessBridge() {
  const settings = useAutoApplySettings();
  if (settings.isLoading) return <Skeleton className="h-72" />;
  return <ProfileReadinessCard settings={settings.data} />;
}
