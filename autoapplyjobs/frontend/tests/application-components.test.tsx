import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ApplicationRow } from "@/components/applications/application-row";
import { ApplicationStatusBadge } from "@/components/applications/application-status-badge";
import type { Application } from "@/lib/api/types";

const application: Application = {
  application_key: "app-1",
  student_id: "student-1",
  request_id: "req-1",
  job_dedupe_key: "job-1",
  company_name: "Stripe",
  title: "Frontend Engineer",
  job_url: "https://jobs.example.com/stripe",
  match_score: 88,
  status: "manual_action_required",
  submitted: false,
  application_method: "campuspe_direct",
  source_platform: "Greenhouse",
  external_application_id: null,
  failure_reason: "Employer requires login.",
  created_at: "2026-01-01T10:00:00.000Z",
  updated_at: "2026-01-01T10:00:00.000Z",
  submitted_at: null,
};

describe("application components", () => {
  it("renders a clear needs-action badge", () => {
    render(<ApplicationStatusBadge status="manual_action_required" />);

    expect(screen.getByText("Needs action")).toBeInTheDocument();
  });

  it("renders application rows without claiming submission", () => {
    render(<ApplicationRow application={application} />);

    expect(screen.getByText("Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Stripe")).toBeInTheDocument();
    expect(screen.getByText("Needs action")).toBeInTheDocument();
  });
});
