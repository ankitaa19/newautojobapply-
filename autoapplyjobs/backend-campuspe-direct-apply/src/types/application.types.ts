export interface ApplicationRecord {
  application_key: string;
  student_id: string;
  request_id: string | null;
  job_dedupe_key: string | null;
  company_name: string | null;
  title: string | null;
  job_url: string | null;
  match_score: number | null;
  /** Kept as a string so new workflow statuses do not break the API. */
  status: string;
  submitted: boolean;
  application_method: string | null;
  source_platform: string | null;
  external_application_id: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
}

/**
 * Input for persisting an application outcome produced by an internal apply
 * path. Mirrors the columns n8n's `Save Application Result` node writes, so
 * all paths converge on the exact same row via `application_key`.
 */
export interface ApplicationSubmissionInput {
  application_key: string;
  student_id: string;
  job_dedupe_key: string;
  request_id: string | null;
  company_name: string | null;
  title: string | null;
  job_url: string | null;
  match_score: number | null;
  status: string;
  submitted: boolean;
  application_method: string;
  source_platform: string | null;
  external_application_id: string | null;
  failure_reason: string | null;
  submitted_at: string | null;
}

export type DirectApplySubmissionInput = ApplicationSubmissionInput;

export interface ApplicationListFilters {
  status?: string;
  company?: string;
  source_platform?: string;
  date_from?: string;
  date_to?: string;
  page: number;
  limit: number;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}
