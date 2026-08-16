"use client";

import { PageContainer } from "@/components/layout/page-container";
import { PreferencesForm } from "@/components/preferences/preferences-form";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/shared/loading-state";
import {
  useAutoApplySettings,
  useUpdateAutoApplySettings,
} from "@/lib/api/hooks";
import { humanizeAPIError } from "@/lib/api/errors";
import type { AutoApplySettings } from "@/lib/api/types";

export default function PreferencesPage() {
  const settings = useAutoApplySettings();
  const update = useUpdateAutoApplySettings();

  async function save(values: AutoApplySettings) {
    await update.mutateAsync(values);
  }

  return (
    <PageContainer
      title="Job Preferences"
      description="Tell CampusPe which jobs should be considered for Auto Apply."
    >
      {settings.isLoading && <Skeleton className="h-[560px]" />}
      {settings.isError && (
        <ErrorState
          description={humanizeAPIError(settings.error)}
          onRetry={() => void settings.refetch()}
        />
      )}
      {settings.data && (
        <PreferencesForm
          initial={settings.data}
          saving={update.isPending}
          onSubmit={save}
        />
      )}
    </PageContainer>
  );
}
