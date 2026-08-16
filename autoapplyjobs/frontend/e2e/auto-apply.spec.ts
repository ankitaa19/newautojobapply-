import { expect, type Page, test } from "@playwright/test";

const settings = {
  enabled: true,
  match_threshold: 75,
  max_applications: 20,
  preferred_locations: ["Bengaluru"],
  employment_types: ["full_time"],
  remote_preference: "any",
  minimum_salary: null,
};

const application = {
  application_key: "app-1",
  student_id: "student-1",
  request_id: "11111111-1111-4111-8111-111111111111",
  job_dedupe_key: "job-1",
  company_name: "Stripe",
  title: "Frontend Engineer",
  job_url: "https://jobs.example.test/stripe/frontend",
  match_score: 88,
  status: "manual_action_required",
  submitted: false,
  application_method: "campuspe_direct",
  source_platform: "Greenhouse",
  external_application_id: null,
  failure_reason: "Employer requires an additional login step.",
  created_at: "2026-01-01T10:00:00.000Z",
  updated_at: "2026-01-01T10:00:00.000Z",
  submitted_at: null,
};

test("login page explains missing Supabase configuration gracefully", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Use your CampusPe student account")).toBeVisible();
});

test("student can save preferences, start Auto Apply, observe completion and inspect applications", async ({
  page,
}) => {
  await seedSession(page);
  let statusCalls = 0;
  await mockBackend(page, {
    status: () => {
      statusCalls += 1;
      return statusCalls === 1 ? "running" : "completed";
    },
  });

  await page.goto("/dashboard");
  await expect(page.getByText("Recent submitted")).toBeVisible();

  await page.goto("/preferences");
  await page.getByLabel("Maximum applications per run").fill("12");
  await page.getByRole("button", { name: /Save preferences/i }).click();
  await expect(page.getByText("Preferences saved")).toBeVisible();

  await page.goto("/auto-apply");
  await page.getByRole("button", { name: /Start Auto Apply/i }).click();
  await expect(page.getByText("Auto Apply is running")).toBeVisible();
  await expect(page.getByText("Completed")).toBeVisible({ timeout: 8_000 });
  await expect(page.getByText("Applications submitted")).toBeVisible();

  await page.goto("/applications");
  await expect(page.getByText("Frontend Engineer")).toBeVisible();
  await page.getByText("Frontend Engineer").click();
  await expect(page.getByRole("heading", { name: "Frontend Engineer" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Action required" })).toBeVisible();
});

test("start backend error is shown safely", async ({ page }) => {
  await seedSession(page);
  await mockBackend(page, {
    startResponse: {
      status: 502,
      body: {
        success: false,
        code: "N8N_UNAVAILABLE",
        message: "Auto Apply is temporarily unavailable. Please try again.",
      },
    },
  });

  await page.goto("/auto-apply");
  await page.getByRole("button", { name: /Start Auto Apply/i }).click();

  await expect(
    page.getByText("We couldn't start Auto Apply right now. Please try again."),
  ).toBeVisible();
});

test("already-running response is shown as a progress state", async ({ page }) => {
  await seedSession(page);
  await mockBackend(page, {
    startResponse: {
      status: 202,
      body: startPayload({ status: "queued", idempotent_replay: true }),
    },
    status: () => "running",
  });

  await page.goto("/auto-apply");
  await page.getByRole("button", { name: /Start Auto Apply/i }).click();

  await expect(page.getByText("Auto Apply is already running")).toBeVisible();
  await expect(page.getByText("Auto Apply is running")).toBeVisible();
  await expect(page.getByRole("button", { name: /Stop Auto Apply/i })).toBeVisible();
});

test("failed terminal request remains visible and applications can be empty", async ({ page }) => {
  await seedSession(page);
  await mockBackend(page, {
    applications: [],
    status: () => "failed",
  });

  await page.goto("/auto-apply");
  await page.getByRole("button", { name: /Start Auto Apply/i }).click();
  await expect(page.getByText("Auto Apply couldn't finish")).toBeVisible();

  await page.goto("/applications");
  await expect(page.getByText("No applications yet")).toBeVisible();
  await expect(page.getByRole("link", { name: /Start Auto Apply/i })).toBeVisible();
});

test("student can stop an active Auto Apply run and start again", async ({ page }) => {
  await seedSession(page);
  let cancelCalled = false;
  await mockBackend(page, {
    status: () => (cancelCalled ? "cancelled" : "running"),
    onCancel: () => {
      cancelCalled = true;
    },
  });

  await page.goto("/auto-apply");
  await page.getByRole("button", { name: /Start Auto Apply/i }).click();
  await expect(page.getByRole("button", { name: /Stop Auto Apply/i })).toBeVisible();
  await page.getByRole("button", { name: /Stop Auto Apply/i }).click();
  await expect(page.getByText("Auto Apply stopped")).toBeVisible();
  await expect(
    page.getByText("Applications already submitted before it was stopped are not affected."),
  ).toBeVisible();
  await page.getByRole("button", { name: /Start Auto Apply Again/i }).click();
  await expect(page.getByText(/Auto Apply started|Auto Apply is already running/)).toBeVisible();
});

async function seedSession(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: {
          id: "auth-user-1",
          aud: "authenticated",
          role: "authenticated",
          email: "asha@example.com",
          user_metadata: { full_name: "Asha Rao" },
        },
      }),
    );
  });
}

async function mockBackend(
  page: Page,
  options: {
    applications?: typeof application[];
    status?: () => "created" | "queued" | "running" | "completed" | "failed" | "cancelled";
    startResponse?: { status: number; body: unknown };
    onCancel?: () => void;
  } = {},
) {
  const apps = options.applications ?? [application];
  await page.route("http://localhost:8081/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/api/auto-apply/settings" && request.method() === "GET") {
      return route.fulfill({ json: { success: true, settings } });
    }
    if (url.pathname === "/api/auto-apply/settings" && request.method() === "PUT") {
      return route.fulfill({ json: { success: true, settings: request.postDataJSON() } });
    }
    if (url.pathname === "/api/auto-apply/start") {
      const response = options.startResponse ?? {
        status: 202,
        body: startPayload({ status: "queued" }),
      };
      return route.fulfill({ status: response.status, json: response.body });
    }
    if (
      url.pathname.startsWith("/api/auto-apply/requests/") &&
      url.pathname.endsWith("/cancel") &&
      request.method() === "POST"
    ) {
      options.onCancel?.();
      return route.fulfill({
        json: {
          success: true,
          request_id: "11111111-1111-4111-8111-111111111111",
          status: "cancelled",
          message: "Auto Apply stopped.",
          started_at: "2026-01-01T10:00:00.000Z",
          finished_at: "2026-01-01T10:01:00.000Z",
          summary: {
            jobs_checked: 24,
            eligible_jobs: 8,
            above_threshold: 8,
            queued: 4,
            attempted: 2,
            submitted: 1,
            manual_action_required: 0,
            needs_review: 0,
            failed: 0,
            already_applied: 0,
          },
        },
      });
    }
    if (url.pathname.startsWith("/api/auto-apply/requests/")) {
      const status = options.status?.() ?? "completed";
      return route.fulfill({
        json: {
          success: true,
          request_id: "11111111-1111-4111-8111-111111111111",
          status,
          started_at: "2026-01-01T10:00:00.000Z",
          finished_at:
            status === "running" || status === "queued"
              ? null
              : "2026-01-01T10:02:00.000Z",
          summary:
            status === "running" || status === "queued"
              ? null
              : {
                  jobs_checked: 24,
                  eligible_jobs: 8,
                  above_threshold: 8,
                  queued: 4,
                  attempted: 4,
                  submitted: status === "failed" ? 0 : 3,
                  manual_action_required: 1,
                  needs_review: 0,
                  failed: status === "failed" ? 1 : 0,
                  already_applied: 0,
                },
        },
      });
    }
    if (url.pathname === "/api/applications") {
      return route.fulfill({
        json: {
          success: true,
          applications: apps,
          pagination: { page: 1, limit: 20, total: apps.length },
        },
      });
    }
    if (url.pathname.startsWith("/api/applications/")) {
      const found = apps.find((item) => url.pathname.endsWith(item.application_key));
      return found
        ? route.fulfill({ json: { success: true, application: found } })
        : route.fulfill({
            status: 404,
            json: { success: false, code: "NOT_FOUND", message: "Resource not found." },
          });
    }
    return route.fallback();
  });
}

function startPayload({
  status,
  idempotent_replay,
}: {
  status: "queued" | "running";
  idempotent_replay?: boolean;
}) {
  return {
    success: true,
    request_id: "11111111-1111-4111-8111-111111111111",
    status,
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
    ...(idempotent_replay ? { idempotent_replay } : {}),
  };
}
