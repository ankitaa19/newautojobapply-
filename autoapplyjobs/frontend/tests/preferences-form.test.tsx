import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PreferencesForm } from "@/components/preferences/preferences-form";
import type { AutoApplySettings } from "@/lib/api/types";

const initial: AutoApplySettings = {
  enabled: true,
  match_threshold: 75,
  max_applications: 20,
  preferred_locations: ["Bengaluru"],
  employment_types: ["full_time"],
  remote_preference: "any",
  minimum_salary: null,
};

describe("PreferencesForm", () => {
  it("loads backend values and saves valid changes", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PreferencesForm initial={initial} saving={false} onSubmit={onSubmit} />);

    const maxApplications = screen.getByLabelText("Maximum applications per run");
    expect(maxApplications).toHaveValue(20);

    await userEvent.clear(maxApplications);
    await userEvent.type(maxApplications, "12");
    await userEvent.click(screen.getByRole("button", { name: /save preferences/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      max_applications: 12,
    })));
  });

  it("keeps the form available when saving fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("Save failed"));
    render(<PreferencesForm initial={initial} saving={false} onSubmit={onSubmit} />);

    const threshold = screen.getByLabelText("Minimum match score");
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "80");
    await userEvent.click(screen.getByRole("button", { name: /save preferences/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /save preferences/i })).toBeEnabled();
  });
});
