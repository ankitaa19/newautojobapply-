"use client";

import { ArrowRight, PauseCircle, PlayCircle } from "lucide-react";
import Link from "next/link";

import { AutoApplyStatusBadge } from "@/components/auto-apply/auto-apply-status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AutoApplyRequest, AutoApplySettings } from "@/lib/api/types";

export function AutoApplyStatusCard({
  settings,
  request,
}: {
  settings?: AutoApplySettings;
  request?: AutoApplyRequest | null;
}) {
  const activeRun =
    request && ["created", "queued", "running"].includes(request.status) ? request : null;
  const enabled = settings?.enabled;

  return (
    <Card className="overflow-hidden border-0 bg-navy text-white shadow-[0_20px_50px_rgba(17,42,86,0.22)]">
      <div className="grid gap-6 p-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-blue-100">
              Auto Apply
            </p>
            {activeRun ? (
              <AutoApplyStatusBadge status={activeRun.status} />
            ) : (
              <span className="rounded-lg bg-white/12 px-2.5 py-1 text-xs font-medium text-white">
                {enabled ? "Active" : "Off"}
              </span>
            )}
          </div>
          <h2 className="mt-4 text-2xl font-semibold tracking-normal">
            {activeRun
              ? "Auto Apply is running"
              : enabled
                ? "CampusPe is ready to find suitable jobs."
                : "Turn on Auto Apply when you are ready."}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
            {activeRun
              ? "CampusPe is checking jobs against your preferences. You can leave this page and come back any time."
              : enabled
                ? "Your preferences are saved. Start a run to let CampusPe queue eligible applications."
                : "Enable Auto Apply in preferences before starting a run."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="secondary">
            <Link href="/preferences">
              Manage preferences <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild>
            <Link href="/auto-apply">
              {activeRun ? (
                <>
                  View progress <PlayCircle className="h-4 w-4" />
                </>
              ) : enabled ? (
                <>
                  Start Auto Apply <PlayCircle className="h-4 w-4" />
                </>
              ) : (
                <>
                  Set up Auto Apply <PauseCircle className="h-4 w-4" />
                </>
              )}
            </Link>
          </Button>
        </div>
      </div>
    </Card>
  );
}
