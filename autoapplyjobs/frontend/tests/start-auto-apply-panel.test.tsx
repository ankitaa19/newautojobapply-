import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { StartAutoApplyPanel } from "@/components/auto-apply/start-auto-apply-panel";

const setActiveRequestId = vi.fn();
const setLastRequestId = vi.fn();
const mutateAsync = vi.fn();
const cancelMutateAsync = vi.fn();
let requestStatus: "queued" | "failed" | null = null;

vi.mock("@/lib/api/hooks", () => ({
  useAutoApplySettings: () => ({
    data: {
      enabled: true,
      match_threshold: 75,
      max_applications: 20,
      preferred_locations: ["Bengaluru"],
      employment_types: ["full_time"],
      remote_preference: "any",
      minimum_salary: null,
    },
  }),
  useStartAutoApply: () => ({
    isPending: false,
    mutateAsync,
  }),
  useCancelAutoApply: () => ({
    isPending: false,
    mutateAsync: cancelMutateAsync,
  }),
  useActiveRequestId: () => [requestStatus ? "request-1" : null, setActiveRequestId],
  useLastRequestId: () => [requestStatus ? "request-1" : null, setLastRequestId],
  useAutoApplyRequest: () => ({
    data: requestStatus
      ? {
          success: true,
          request_id: "request-1",
          status: requestStatus,
          started_at: "2026-01-01T10:00:00.000Z",
          finished_at: requestStatus === "failed" ? "2026-01-01T10:02:00.000Z" : null,
          summary: null,
        }
      : undefined,
    isError: false,
    refetch: vi.fn(),
  }),
}));

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <StartAutoApplyPanel />
    </QueryClientProvider>,
  );
}

describe("StartAutoApplyPanel", () => {
  beforeEach(() => {
    requestStatus = null;
    mutateAsync.mockReset();
    cancelMutateAsync.mockReset();
    setActiveRequestId.mockClear();
    setLastRequestId.mockClear();
  });

  it("prevents duplicate submissions while the user action is in progress", async () => {
    mutateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                success: true,
                request_id: "request-1",
                status: "queued",
                started_at: "2026-01-01T10:00:00.000Z",
                finished_at: null,
                summary: {
                  jobs_checked: 0,
                  eligible_jobs: 0,
                  above_threshold: 0,
                  queued: 0,
                  attempted: 0,
                  submitted: 0,
                  manual_action_required: 0,
                  needs_review: 0,
                  failed: 0,
                  already_applied: 0,
                },
              }),
            25,
          );
        }),
    );
    renderPanel();

    await userEvent.dblClick(screen.getByRole("button", { name: /start auto apply/i }));

    expect(mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("shows a failed terminal run without treating it as active", () => {
    requestStatus = "failed";
    renderPanel();

    expect(screen.getByText("Auto Apply couldn't finish")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start auto apply/i })).toBeEnabled();
  });
});
