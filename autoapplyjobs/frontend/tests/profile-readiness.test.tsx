import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProfileReadinessCard } from "@/components/profile/profile-readiness-card";

describe("ProfileReadinessCard", () => {
  it("does not fabricate a profile completion percentage", () => {
    render(
      <ProfileReadinessCard
        settings={{
          enabled: true,
          match_threshold: 75,
          max_applications: 20,
          preferred_locations: ["Bengaluru"],
          employment_types: ["full_time"],
          remote_preference: "any",
          minimum_salary: null,
        }}
      />,
    );

    expect(screen.getByText("Auto Apply setup")).toBeInTheDocument();
    expect(screen.getByText("2 of 2 available checks complete")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Resume\/profile readiness will appear here/),
    ).toBeInTheDocument();
  });
});
