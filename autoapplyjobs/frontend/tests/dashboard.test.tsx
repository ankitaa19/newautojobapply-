import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/(app)/dashboard/page";

vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({
    user: {
      email: "asha@example.com",
      user_metadata: { full_name: "Asha Rao" },
    },
  }),
}));

vi.mock("@/lib/api/hooks", () => ({
  useAutoApplySettings: () => ({
    isLoading: false,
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
  useApplications: () => ({
    isLoading: false,
    data: {
      applications: [
        {
          application_key: "app-1",
          company_name: "Stripe",
          title: "Frontend Engineer",
          status: "submitted",
          submitted: true,
          submitted_at: "2026-01-01T10:00:00.000Z",
          created_at: "2026-01-01T10:00:00.000Z",
        },
      ],
    },
  }),
  useActiveRequestId: () => ["request-1", vi.fn()],
  useAutoApplyRequest: () => ({
    data: {
      success: true,
      request_id: "request-1",
      status: "completed",
      started_at: "2026-01-01T10:00:00.000Z",
      finished_at: "2026-01-01T10:02:00.000Z",
      summary: { above_threshold: 12 },
    },
  }),
}));

describe("DashboardPage", () => {
  it("labels page-limited application counts as recent, not global totals", () => {
    render(<DashboardPage />);

    expect(screen.getByText("Recent submitted")).toBeInTheDocument();
    expect(screen.getByText("Recent needs action")).toBeInTheDocument();
    expect(screen.getByText("Recent responses")).toBeInTheDocument();
    expect(screen.queryByText("Applications sent")).not.toBeInTheDocument();
  });
});
