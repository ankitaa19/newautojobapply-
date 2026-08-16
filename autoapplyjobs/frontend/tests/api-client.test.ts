import { afterEach, describe, expect, it, vi } from "vitest";

import { APIClient } from "@/lib/api/client";
import { APIError } from "@/lib/api/errors";
import { startAutoApply } from "@/lib/api/auto-apply";
import { signin, signup } from "@/lib/api/auth";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("public auth API", () => {
  it("signs in through backend without sending a bearer token", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          success: true,
          session: {
            access_token: "access-token",
            refresh_token: "refresh-token",
            expires_in: 3600,
            token_type: "bearer",
            user: { id: "auth-user-1", email: "asha@example.com" },
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await signin({
      identifier: "919999999999",
      password: "correct-password",
    });

    expect(response.session.access_token).toBe("access-token");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/auth/signin");
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
    expect(JSON.parse(String(init?.body))).toMatchObject({
      identifier: "919999999999",
    });
  });

  it("requests signup OTP through backend only", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          success: true,
          student_id: "student-1",
          challenge_id: "challenge-1",
          whatsapp_number_masked: "****5840",
          whatsapp_verified: false,
        }),
        { status: 201 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await signup({
      full_name: "Neha Sharma",
      whatsapp_number: "76780 85840",
      email: "neha@example.com",
      password: "correct-password",
    });

    expect(response.challenge_id).toBe("challenge-1");
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/auth/signup");
  });
});

describe("APIClient", () => {
  it("sends bearer token and idempotency key for Auto Apply start", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          success: true,
          request_id: "req-1",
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
        { status: 202 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = new APIClient(async () => "access-token", "http://backend.test");

    const response = await startAutoApply(client, {}, "click-1");

    expect(response.status).toBe("queued");
    const [, init] = fetchMock.mock.calls[0]!;
    const headers = init?.headers as Headers;
    expect(headers.get("authorization")).toBe("Bearer access-token");
    expect(headers.get("idempotency-key")).toBe("click-1");
  });

  it("normalizes backend error responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: false,
            code: "RUN_ALREADY_ACTIVE",
            message: "An Auto Apply run is already in progress.",
          }),
          { status: 409 },
        ),
      ),
    );
    const client = new APIClient(async () => "access-token", "http://backend.test");

    await expect(client.request("/api/auto-apply/start")).rejects.toMatchObject({
      code: "RUN_ALREADY_ACTIVE",
      status: 409,
    });
  });

  it("requires an access token before making a request", async () => {
    const client = new APIClient(async () => null, "http://backend.test");

    await expect(client.request("/api/applications")).rejects.toBeInstanceOf(APIError);
  });
});
