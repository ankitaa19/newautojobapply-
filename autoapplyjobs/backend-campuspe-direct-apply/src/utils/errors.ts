export const ERROR_CODES = {
  AUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  STUDENT_NOT_FOUND: 404,
  NOT_FOUND: 404,
  AUTO_APPLY_DISABLED: 409,
  AUTO_APPLY_PROFILE_INCOMPLETE: 422,
  INVALID_SETTINGS: 400,
  INVALID_REQUEST: 400,
  INVALID_CREDENTIALS: 401,
  RATE_LIMITED: 429,
  INVALID_JOB_QUERY: 400,
  JOB_NOT_FOUND: 404,
  JOB_NO_LONGER_AVAILABLE: 410,
  RUN_ALREADY_ACTIVE: 409,
  N8N_UNAVAILABLE: 502,
  N8N_TIMEOUT: 504,
  N8N_INVALID_RESPONSE: 502,
  N8N_CALLBACK_REJECTED: 401,
  JOB_INACTIVE: 410,
  JOB_EXPIRED: 410,
  NOT_CAMPUSPE_DIRECT: 422,
  ALREADY_APPLIED: 409,
  PERSISTENCE_FAILURE: 500,
  DATABASE_ERROR: 500,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

const SAFE_MESSAGES: Record<ErrorCode, string> = {
  AUTH_REQUIRED: 'Authentication is required.',
  FORBIDDEN: 'You do not have access to this resource.',
  STUDENT_NOT_FOUND: 'Student profile was not found.',
  NOT_FOUND: 'Resource not found.',
  AUTO_APPLY_DISABLED: 'Auto Apply is disabled for your account.',
  AUTO_APPLY_PROFILE_INCOMPLETE: 'Please complete your resume before using Auto Apply.',
  INVALID_SETTINGS: 'The provided Auto Apply settings are invalid.',
  INVALID_REQUEST: 'The request is invalid.',
  INVALID_CREDENTIALS: 'Invalid sign in details.',
  RATE_LIMITED: 'Please wait before trying again.',
  INVALID_JOB_QUERY: 'The provided job query is invalid.',
  JOB_NOT_FOUND: 'Job was not found.',
  JOB_NO_LONGER_AVAILABLE: 'Job is no longer available.',
  RUN_ALREADY_ACTIVE: 'An Auto Apply run is already in progress.',
  N8N_UNAVAILABLE: 'Auto Apply is temporarily unavailable. Please try again.',
  N8N_TIMEOUT: 'Auto Apply is taking longer than expected. Please check back shortly.',
  N8N_INVALID_RESPONSE: 'Auto Apply returned an unexpected result. Please try again.',
  N8N_CALLBACK_REJECTED: 'Callback authentication failed.',
  JOB_INACTIVE: 'Job is not currently active.',
  JOB_EXPIRED: 'Job has expired.',
  NOT_CAMPUSPE_DIRECT: 'Job is not eligible for CampusPe Direct Apply.',
  ALREADY_APPLIED: 'An active application already exists for this student and job.',
  PERSISTENCE_FAILURE: 'Application could not be persisted. Please try again.',
  DATABASE_ERROR: 'Something went wrong. Please try again.',
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
};

export interface AppErrorOptions {
  /** Client safe message. Falls back to a generic message for the code. */
  message?: string;
  /** Extra client-safe details (e.g. validation issues). */
  details?: unknown;
  /** Internal-only context; logged, never returned to the client. */
  internal?: Record<string, unknown>;
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;
  readonly internal?: Record<string, unknown>;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    super(options.message ?? SAFE_MESSAGES[code]);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = ERROR_CODES[code];
    this.details = options.details;
    this.internal = options.internal;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }

  toClientPayload(): { success: false; code: ErrorCode; message: string; details?: unknown } {
    return {
      success: false,
      code: this.code,
      message: this.message,
      ...(this.details === undefined ? {} : { details: this.details }),
    };
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;
  return new AppError('INTERNAL_ERROR', { cause: error });
}
