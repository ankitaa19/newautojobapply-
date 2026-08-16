export const REMOTE_PREFERENCES = ['any', 'remote', 'hybrid', 'onsite'] as const;
export type RemotePreference = (typeof REMOTE_PREFERENCES)[number];

export const EMPLOYMENT_TYPES = [
  'full_time',
  'part_time',
  'internship',
  'contract',
  'temporary',
  'freelance',
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

/** Lifecycle of a single Auto Apply run owned by this backend. */
export const AUTO_APPLY_REQUEST_STATUSES = [
  'created',
  'queued',
  'running',
  'completed',
  'partial_success',
  'failed',
  'cancelled',
] as const;
export type AutoApplyRequestStatus = (typeof AUTO_APPLY_REQUEST_STATUSES)[number];

export const ACTIVE_AUTO_APPLY_STATUSES: readonly AutoApplyRequestStatus[] = [
  'created',
  'queued',
  'running',
];

/**
 * Known application statuses. The list is intentionally not exhaustive of what
 * the database may hold: unknown values are passed through as plain strings.
 */
export const KNOWN_APPLICATION_STATUSES = [
  'queued',
  'submitted',
  'applied',
  'manual_action_required',
  'needs_review',
  'failed',
  'already_applied',
  'shortlisted',
  'interview',
  'selected',
  'rejected',
] as const;
export type KnownApplicationStatus = (typeof KNOWN_APPLICATION_STATUSES)[number];

/**
 * Statuses that count as "already has a live application" for duplicate
 * protection. Mirrors the n8n `Duplicate Check` Postgres node exactly - do
 * not diverge from that list.
 */
export const ACTIVE_APPLICATION_STATUSES: readonly string[] = [
  'queued',
  'submitted',
  'applied',
  'shortlisted',
  'interview',
  'selected',
];

export const MATCH_THRESHOLD_MIN = 0;
export const MATCH_THRESHOLD_MAX = 100;
export const MAX_APPLICATIONS_MIN = 1;
export const MAX_APPLICATIONS_MAX = 50;

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** n8n rejects signed requests older than this; kept here for documentation parity. */
export const SIGNATURE_MAX_AGE_SECONDS = 300;

export const HEADER_TIMESTAMP = 'x-campuspe-timestamp';
export const HEADER_REQUEST_ID = 'x-campuspe-request-id';
export const HEADER_SIGNATURE = 'x-campuspe-signature';
export const HEADER_IDEMPOTENCY_KEY = 'idempotency-key';

export const TABLES = {
  students: 'campuspe_students',
  applications: 'campuspe_applications',
  applicationNotifications: 'campuspe_application_notifications',
  authChallenges: 'campuspe_auth_challenges',
  jobs: 'campuspe_jobs',
  autoApplySettings: 'campuspe_auto_apply_settings',
  autoApplyRequests: 'campuspe_auto_apply_requests',
  auditLog: 'campuspe_auto_apply_audit_log',
} as const;
