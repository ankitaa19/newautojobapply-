import { APIError } from "./errors";
import type {
  APIErrorPayload,
  ForgotPasswordRequestResponse,
  ForgotPasswordResetResponse,
  ForgotPasswordVerifyResponse,
  SigninResponse,
  SignupResponse,
  VerifySignupResponse,
} from "./types";

const DEFAULT_API_BASE_URL = "http://localhost:8081";
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL;

export interface SignupInput {
  full_name: string;
  whatsapp_number: string;
  email: string;
  password: string;
}

export async function signup(input: SignupInput): Promise<SignupResponse> {
  return publicRequest("/api/auth/signup", input);
}

export async function resendSignupOtp(input: SignupInput): Promise<SignupResponse> {
  return publicRequest("/api/auth/signup/resend-whatsapp", input);
}

export async function verifySignup(input: {
  challenge_id: string;
  otp: string;
}): Promise<VerifySignupResponse> {
  return publicRequest("/api/auth/signup/verify-whatsapp", input);
}

export async function signin(input: {
  identifier: string;
  password: string;
}): Promise<SigninResponse> {
  return publicRequest("/api/auth/signin", input);
}

export async function requestPasswordReset(input: {
  whatsapp_number: string;
}): Promise<ForgotPasswordRequestResponse> {
  return publicRequest("/api/auth/forgot-password/request", input);
}

export async function verifyPasswordReset(input: {
  whatsapp_number: string;
  otp: string;
}): Promise<ForgotPasswordVerifyResponse> {
  return publicRequest("/api/auth/forgot-password/verify", input);
}

export async function resetPassword(input: {
  reset_token: string;
  password: string;
  confirm_password: string;
}): Promise<ForgotPasswordResetResponse> {
  return publicRequest("/api/auth/forgot-password/reset", input);
}

async function publicRequest<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(new URL(path, API_BASE_URL), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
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
