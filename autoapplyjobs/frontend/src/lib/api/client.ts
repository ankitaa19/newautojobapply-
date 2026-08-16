import { APIError } from "./errors";
import type { APIErrorPayload } from "./types";

const DEFAULT_API_BASE_URL = "http://localhost:8081";

export type TokenProvider = () => Promise<string | null>;

export class APIClient {
  constructor(
    private readonly getAccessToken: TokenProvider,
    private readonly baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL,
  ) {}

  async request<T>(
    path: string,
    options: RequestInit & { idempotencyKey?: string } = {},
  ): Promise<T> {
    const token = await this.getAccessToken();
    if (!token) {
      throw new APIError({
        code: "AUTH_REQUIRED",
        message: "Authentication is required.",
        status: 401,
      });
    }

    const headers = new Headers(options.headers);
    headers.set("authorization", `Bearer ${token}`);
    if (options.body && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    if (options.idempotencyKey) {
      headers.set("idempotency-key", options.idempotencyKey);
    }

    let response: Response;
    try {
      response = await fetch(new URL(path, this.baseUrl), {
        ...options,
        headers,
      });
    } catch {
      throw new APIError({
        code: "NETWORK_ERROR",
        message: "We couldn't reach CampusPe. Check your connection and try again.",
        status: 0,
      });
    }

    const payload = (await readJson(response)) as unknown;
    if (!response.ok) {
      const errorPayload = isAPIErrorPayload(payload)
        ? payload
        : ({
            success: false,
            code: "INTERNAL_ERROR",
            message: "Something went wrong. Please try again.",
          } satisfies APIErrorPayload);
      throw new APIError({
        code: errorPayload.code,
        message: errorPayload.message,
        status: response.status,
        details: errorPayload.details,
      });
    }

    return payload as T;
  }
}

async function readJson(response: Response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new APIError({
      code: "INTERNAL_ERROR",
      message: "CampusPe returned an unexpected response.",
      status: response.status,
    });
  }
}

function isAPIErrorPayload(value: unknown): value is APIErrorPayload {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    (value as { success?: unknown }).success === false &&
    typeof (value as { code?: unknown }).code === "string" &&
    typeof (value as { message?: unknown }).message === "string"
  );
}
