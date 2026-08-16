"use client";

import { FileText, Info, UserRound } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { ProfileReadinessCard } from "@/components/profile/profile-readiness-card";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/shared/loading-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAutoApplySettings } from "@/lib/api/hooks";
import { useAuth } from "@/providers/auth-provider";

export default function ProfilePage() {
  const { user } = useAuth();
  const settings = useAutoApplySettings();

  return (
    <PageContainer
      title="Profile"
      description="Your application profile powers Auto Apply. Some profile fields are not exposed by the backend API yet."
    >
      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Personal information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary-soft text-primary">
                <UserRound className="h-6 w-6" />
              </span>
              <div>
                <p className="font-medium text-foreground">
                  {(user?.user_metadata?.full_name as string | undefined) ?? "Student"}
                </p>
                <p className="text-sm text-muted">{user?.email ?? "Email unavailable"}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        {settings.isLoading ? (
          <Skeleton className="h-72" />
        ) : settings.isError ? (
          <ErrorState description="Could not load readiness data." />
        ) : (
          <ProfileReadinessCard settings={settings.data} />
        )}
      </div>
      <Card className="border-blue-100 bg-blue-50/70">
        <CardContent className="flex gap-3 pt-5">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold text-foreground">Profile editing needs backend support</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              The current backend does not expose profile, resume upload, education,
              skills, or experience update endpoints. This page shows authenticated
              account information and readiness signals available from the existing
              settings API.
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex gap-3 pt-5">
          <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
          <p className="text-sm leading-6 text-muted">
            Resume preview and replacement are intentionally disabled until the
            backend owns those operations.
          </p>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
