import type { AutoApplyRequest, AutoApplyStatus } from "./types";

export const ACTIVE_AUTO_APPLY_STATUSES: readonly AutoApplyStatus[] = [
  "created",
  "queued",
  "running",
];

export const TERMINAL_AUTO_APPLY_STATUSES: readonly AutoApplyStatus[] = [
  "completed",
  "partial_success",
  "failed",
  "cancelled",
];

export function shouldPollAutoApplyStatus(status?: AutoApplyStatus | null) {
  return Boolean(status && ACTIVE_AUTO_APPLY_STATUSES.includes(status));
}

export function isTerminalAutoApplyStatus(status?: AutoApplyStatus | null) {
  return Boolean(status && TERMINAL_AUTO_APPLY_STATUSES.includes(status));
}

export function requestMayHaveApplicationChanges(request?: AutoApplyRequest | null) {
  return Boolean(
    request &&
      isTerminalAutoApplyStatus(request.status) &&
      request.status !== "cancelled",
  );
}
