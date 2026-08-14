export const ERROR_CODES = {
  AUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  STUDENT_NOT_FOUND: 404,
  NOT_FOUND: 404,
  AUTO_APPLY_DISABLED: 409,
  AUTO_APPLY_PROFILE_INCOMPLETE: 422,
  INVALID_SETTINGS: 400,
  INVALID_REQUEST: 400,
  RATE_LIMITED: 429,
  RUN_ALREADY_ACTIVE: 409,
  N8N_UNAVAILABLE: 502,
  N8N_TIMEOUT: 504,
  N8N_INVALID_RESPONSE: 502,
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
  RATE_LIMITED: 'Too many Auto Apply runs. Please try again later.',
  RUN_ALREADY_ACTIVE: 'An Auto Apply run is already in progress.',
  N8N_UNAVAILABLE: 'Auto Apply is temporarily unavailable. Please try again.',
  N8N_TIMEOUT: 'Auto Apply is taking longer than expected. Please check back shortly.',
  N8N_INVALID_RESPONSE: 'Auto Apply returned an unexpected result. Please try again.',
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
