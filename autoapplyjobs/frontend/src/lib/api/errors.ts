import type { APIErrorPayload } from "./types";

export class APIError extends Error {
  readonly code: APIErrorPayload["code"] | "NETWORK_ERROR";
  readonly status: number;
  readonly details?: unknown;

  constructor({
    code,
    message,
    status,
    details,
  }: {
    code: APIError["code"];
    message: string;
    status: number;
    details?: unknown;
  }) {
    super(message);
    this.name = "APIError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function humanizeAPIError(error: unknown) {
  if (!(error instanceof APIError)) {
    return "Something went wrong. Please try again.";
  }
  if (error.code === "RUN_ALREADY_ACTIVE") return "Auto Apply is already running.";
  if (error.code === "AUTO_APPLY_PROFILE_INCOMPLETE") return "Complete your profile before starting Auto Apply.";
  if (error.code === "RATE_LIMITED") return "Please wait before trying again.";
  if (error.code === "AUTH_REQUIRED") return "Please sign in again.";
  if (error.code === "INVALID_CREDENTIALS") return "Invalid sign in details.";
  if (error.code === "INVALID_JOB_QUERY") return "Check your job filters and try again.";
  if (error.code === "JOB_NOT_FOUND") return "This job could not be found.";
  if (error.code === "JOB_NO_LONGER_AVAILABLE") return "This job is no longer available.";
  if (error.code === "N8N_TIMEOUT" || error.code === "N8N_UNAVAILABLE") {
    return "We couldn't start Auto Apply right now. Please try again.";
  }
  return error.message;
}
