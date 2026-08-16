import { describe, expect, it } from "vitest";

import {
  requestMayHaveApplicationChanges,
  shouldPollAutoApplyStatus,
} from "@/lib/api/auto-apply-state";
import type { AutoApplyRequest } from "@/lib/api/types";

function request(status: AutoApplyRequest["status"]): AutoApplyRequest {
  return {
    success: true,
    request_id: `request-${status}`,
    status,
    started_at: "2026-01-01T10:00:00.000Z",
    finished_at: null,
    summary: null,
  };
}

describe("Auto Apply state helpers", () => {
  it.each(["created", "queued", "running"] as const)(
    "continues polling for %s",
    (status) => {
      expect(shouldPollAutoApplyStatus(status)).toBe(true);
    },
  );

  it.each(["completed", "partial_success", "failed", "cancelled"] as const)(
    "stops polling for terminal %s",
    (status) => {
      expect(shouldPollAutoApplyStatus(status)).toBe(false);
    },
  );

  it("identifies terminal requests that may change application caches", () => {
    expect(requestMayHaveApplicationChanges(request("completed"))).toBe(true);
    expect(requestMayHaveApplicationChanges(request("partial_success"))).toBe(true);
    expect(requestMayHaveApplicationChanges(request("failed"))).toBe(true);
    expect(requestMayHaveApplicationChanges(request("cancelled"))).toBe(false);
    expect(requestMayHaveApplicationChanges(request("running"))).toBe(false);
  });
});
