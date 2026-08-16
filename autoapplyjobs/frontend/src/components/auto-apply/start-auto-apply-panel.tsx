"use client";

import { PlayCircle, Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { AutoApplyProgress } from "./auto-apply-progress";
import { AutoApplySummaryGrid } from "./auto-apply-summary";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  useActiveRequestId,
  useAutoApplyRequest,
  useAutoApplySettings,
  useCancelAutoApply,
  useLastRequestId,
  useStartAutoApply,
} from "@/lib/api/hooks";
import {
  isTerminalAutoApplyStatus,
  requestMayHaveApplicationChanges,
  shouldPollAutoApplyStatus,
} from "@/lib/api/auto-apply-state";
import { humanizeAPIError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/query/keys";

export function StartAutoApplyPanel() {
  const settings = useAutoApplySettings();
  const start = useStartAutoApply();
  const cancel = useCancelAutoApply();
  const [activeRequestId, setActiveRequestId] = useActiveRequestId();
  const [lastRequestId, setLastRequestId] = useLastRequestId();
  const [longRunningRequestId, setLongRunningRequestId] = useState<string | null>(null);
  const displayRequestId = activeRequestId ?? lastRequestId;
  const request = useAutoApplyRequest(displayRequestId);
  const queryClient = useQueryClient();
  const handledTerminalRequestId = useRef<string | null>(null);
  const startActionInFlightRef = useRef(false);

  useEffect(() => {
    if (start.data?.request_id) {
      setActiveRequestId(start.data.request_id);
      setLastRequestId(start.data.request_id);
      handledTerminalRequestId.current = null;
    }
  }, [setActiveRequestId, setLastRequestId, start.data?.request_id]);

  useEffect(() => {
    const data = request.data;
    if (!data || !isTerminalAutoApplyStatus(data.status)) return;
    setLastRequestId(data.request_id);
    if (activeRequestId === data.request_id) {
      setActiveRequestId(null);
    }
    if (handledTerminalRequestId.current !== data.request_id) {
      handledTerminalRequestId.current = data.request_id;
      if (requestMayHaveApplicationChanges(data)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.applications.all });
      }
    }
  }, [activeRequestId, queryClient, request.data, setActiveRequestId, setLastRequestId]);

  async function handleStart() {
    if (
      !settings.data ||
      start.isPending ||
      startActionInFlightRef.current ||
      shouldPollAutoApplyStatus(request.data?.status)
    ) {
      return;
    }
    startActionInFlightRef.current = true;
    try {
      const response = await start.mutateAsync({
        match_threshold: settings.data.match_threshold,
        max_applications: settings.data.max_applications,
        preferred_locations: settings.data.preferred_locations,
        employment_types: settings.data.employment_types,
        remote_preference: settings.data.remote_preference,
        minimum_salary: settings.data.minimum_salary,
      });
      toast.success(
        response.idempotent_replay
          ? "Auto Apply is already running"
          : "Auto Apply started",
      );
    } catch (error) {
      toast.error(humanizeAPIError(error));
    } finally {
      startActionInFlightRef.current = false;
    }
  }

  async function handleCancel() {
    const requestId = currentRequest?.request_id;
    if (!requestId || !running || cancel.isPending) return;

    try {
      const response = await cancel.mutateAsync(requestId);
      setLastRequestId(response.request_id);
      if (response.status === "cancelled" && activeRequestId === response.request_id) {
        setActiveRequestId(null);
      }
      toast.success(response.message);
    } catch (error) {
      toast.error(humanizeAPIError(error));
    }
  }

  const currentRequest = request.data ?? start.data;
  const running = shouldPollAutoApplyStatus(currentRequest?.status);
  const terminalSummary =
    currentRequest && !running && currentRequest.summary ? currentRequest.summary : null;
  const failedTerminal = currentRequest?.status === "failed";
  const cancelledTerminal = currentRequest?.status === "cancelled";
  const completedTerminal =
    currentRequest?.status === "completed" || currentRequest?.status === "partial_success";

  useEffect(() => {
    if (!running || !currentRequest?.request_id) return;
    const requestId = currentRequest.request_id;
    const timer = window.setTimeout(() => setLongRunningRequestId(requestId), 30_000);
    return () => window.clearTimeout(timer);
  }, [currentRequest?.request_id, running]);

  const showLongRunningNotice =
    running && currentRequest?.request_id === longRunningRequestId;

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Auto Apply</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <p className="text-xl font-semibold text-foreground">
              {running
                ? "CampusPe is checking jobs now."
                : settings.data?.enabled
                  ? "Ready to run with your saved preferences."
                  : "Auto Apply is currently off."}
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              Starting Auto Apply creates a backend request and returns quickly.
              The browser polls CampusPe for status while the backend workflow finishes separately.
            </p>
            <div className="mt-4 flex items-center gap-3 text-sm text-muted">
              <Switch checked={Boolean(settings.data?.enabled)} disabled />
              {settings.data?.enabled ? "Enabled in preferences" : "Enable in preferences first"}
            </div>
          </div>
          {running ? (
            <Button size="lg" variant="danger" onClick={handleCancel} disabled={cancel.isPending}>
              <Square className="h-5 w-5" />
              {cancel.isPending ? "Stopping..." : "Stop Auto Apply"}
            </Button>
          ) : (
            <Button
              size="lg"
              onClick={handleStart}
              disabled={!settings.data?.enabled || start.isPending}
            >
              <PlayCircle className="h-5 w-5" />
              {start.isPending ? "Starting..." : "Start Auto Apply"}
            </Button>
          )}
        </CardContent>
      </Card>

      {request.isError && (
        <ErrorState
          description={humanizeAPIError(request.error)}
          onRetry={() => void request.refetch()}
        />
      )}
      {currentRequest && <AutoApplyProgress request={currentRequest} />}
      {showLongRunningNotice && (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-semibold text-foreground">This run is taking longer than expected.</p>
              <p className="mt-1 text-sm text-muted">
                CampusPe is still checking the request status.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => void request.refetch()}>
                Check Status
              </Button>
              <Button variant="danger" onClick={handleCancel} disabled={cancel.isPending}>
                {cancel.isPending ? "Stopping..." : "Stop Auto Apply"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {cancelledTerminal && (
        <Card>
          <CardHeader>
            <CardTitle>Auto Apply stopped</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm leading-6 text-muted">
              You stopped this Auto Apply run. Applications already submitted before it was stopped are not affected.
            </p>
            <Button onClick={handleStart} disabled={!settings.data?.enabled || start.isPending}>
              <PlayCircle className="h-4 w-4" />
              {start.isPending ? "Starting..." : "Start Auto Apply Again"}
            </Button>
          </CardContent>
        </Card>
      )}
      {completedTerminal && terminalSummary && (
        <Card>
          <CardHeader>
            <CardTitle>Auto Apply complete</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted">
              {terminalSummary.jobs_checked} jobs checked, {terminalSummary.submitted} applications submitted,{" "}
              {terminalSummary.manual_action_required + terminalSummary.needs_review} need your action.
            </p>
            <Button asChild variant="secondary">
              <Link href="/applications">View Applications</Link>
            </Button>
          </CardContent>
        </Card>
      )}
      {failedTerminal && (
        <ErrorState
          title="Auto Apply couldn't finish"
          description="Something interrupted this run. You can try again."
          onRetry={handleStart}
        />
      )}
      {terminalSummary && !cancelledTerminal && <AutoApplySummaryGrid summary={terminalSummary} />}
    </div>
  );
}
