import { describe, expect, it } from "vitest";

import { preferencesSchema } from "@/lib/validation/preferences";

describe("preferencesSchema", () => {
  it("accepts the backend-supported settings contract", () => {
    const parsed = preferencesSchema.parse({
      enabled: true,
      match_threshold: 75,
      max_applications: 20,
      preferred_locations: ["Bengaluru", "Pune"],
      employment_types: ["full_time", "internship"],
      remote_preference: "hybrid",
      minimum_salary: null,
    });

    expect(parsed.enabled).toBe(true);
  });

  it("rejects unsupported employment types", () => {
    expect(() =>
      preferencesSchema.parse({
        enabled: true,
        match_threshold: 75,
        max_applications: 20,
        preferred_locations: ["Bengaluru"],
        employment_types: ["gig"],
        remote_preference: "any",
        minimum_salary: null,
      }),
    ).toThrow();
  });
});
