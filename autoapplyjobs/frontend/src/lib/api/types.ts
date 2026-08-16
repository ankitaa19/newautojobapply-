export type EmploymentType =
  | "full_time"
  | "part_time"
  | "internship"
  | "contract"
  | "temporary"
  | "freelance";

export type RemotePreference = "any" | "remote" | "hybrid" | "onsite";

export type AutoApplyStatus =
  | "created"
  | "queued"
  | "running"
  | "completed"
  | "partial_success"
  | "failed"
  | "cancelled";

export interface AutoApplySettings {
  enabled: boolean;
  match_threshold: number;
  max_applications: number;
  preferred_locations: string[];
  employment_types: EmploymentType[];
  remote_preference: RemotePreference;
  minimum_salary: number | null;
}

export interface AutoApplySummary {
  jobs_checked: number;
  eligible_jobs: number;
  above_threshold: number;
  queued: number;
  attempted: number;
  submitted: number;
  manual_action_required: number;
  needs_review: number;
  failed: number;
  already_applied: number;
}

export interface AutoApplyRequest {
  success: true;
  request_id: string;
  status: AutoApplyStatus;
  started_at: string;
  finished_at: string | null;
  summary: AutoApplySummary | null;
  idempotent_replay?: boolean;
}

export interface StartAutoApplyResponse {
  success: true;
  request_id: string;
  status: AutoApplyStatus;
  started_at: string;
  finished_at: string | null;
  summary: AutoApplySummary;
  idempotent_replay?: boolean;
}

export interface CancelAutoApplyResponse {
  success: true;
  request_id: string;
  status: AutoApplyStatus;
  message: string;
  started_at: string;
  finished_at: string | null;
  summary: AutoApplySummary;
}

export type StartAutoApplyInput = Partial<
  Omit<AutoApplySettings, "enabled">
>;

export interface Application {
  application_key: string;
  student_id: string;
  request_id: string | null;
  job_dedupe_key: string | null;
  company_name: string | null;
  title: string | null;
  job_url: string | null;
  match_score: number | null;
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

export interface Pagination {
  page: number;
  limit: number;
  total: number;
}

export interface JobsPagination extends Pagination {
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

export type JobSort = "newest" | "oldest" | "quality" | "company" | "title";

export interface JobFilters {
  search?: string;
  location?: string;
  city?: string;
  state?: string;
  country?: string;
  remote_status?: string;
  employment_type?: EmploymentType | string;
  role_category?: string;
  department?: string;
  category?: string;
  experience_max?: number;
  minimum_salary?: number;
  skills?: string;
  sort?: JobSort;
  page?: number;
  limit?: number;
}

export interface JobListItem {
  id: number;
  job_id: string | null;
  dedupe_key: string;
  company_name: string | null;
  title: string | null;
  description_excerpt?: string | null;
  location: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  remote_status: string | null;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
  salary_period: string | null;
  experience_min: number | null;
  experience_max: number | null;
  skills: string[] | null;
  role_category: string | null;
  department: string | null;
  category: string | null;
  job_url: string | null;
  source_platform: string | null;
  posted_at: string | null;
  expires_at: string | null;
  quality_score: number | null;
  match_score?: number | null;
  is_active: boolean;
  apply_supported: boolean;
  campuspe_direct: boolean;
}

export interface JobDetail extends Omit<JobListItem, "description_excerpt"> {
  description: string | null;
  responsibilities: string | null;
  requirements: string | null;
  team: string | null;
  salary: string | null;
  education: string[] | null;
  graduation_years: number[] | null;
  eligible_courses: string[] | null;
  eligible_branches: string[] | null;
  minimum_cgpa: number | null;
  requires_login: boolean | null;
  requires_mfa: boolean | null;
  has_captcha: boolean | null;
  has_assessment: boolean | null;
  screening_questions: unknown;
  blocker_check_status: string | null;
  source_name: string | null;
  source_job_id: string | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  normalization_version: string | null;
  enrichment_status: string | null;
  enrichment_sources: string[] | null;
  unknown_fields: string[] | null;
}

export interface ApplicationFilters {
  status?: string;
  company?: string;
  source_platform?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  limit?: number;
}

export interface APIErrorPayload {
  success: false;
  code:
    | "AUTH_REQUIRED"
    | "FORBIDDEN"
    | "STUDENT_NOT_FOUND"
    | "NOT_FOUND"
    | "AUTO_APPLY_DISABLED"
    | "AUTO_APPLY_PROFILE_INCOMPLETE"
    | "INVALID_SETTINGS"
    | "INVALID_REQUEST"
    | "INVALID_CREDENTIALS"
    | "INVALID_JOB_QUERY"
    | "JOB_NOT_FOUND"
    | "JOB_NO_LONGER_AVAILABLE"
    | "RATE_LIMITED"
    | "RUN_ALREADY_ACTIVE"
    | "N8N_UNAVAILABLE"
    | "N8N_TIMEOUT"
    | "N8N_INVALID_RESPONSE"
    | "DATABASE_ERROR"
    | "INTERNAL_ERROR";
  message: string;
  details?: unknown;
}

export interface AuthSessionResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number | null;
  token_type: string;
  user: {
    id: string;
    email: string | null;
  };
}

export interface SignupResponse {
  success: true;
  student_id: string;
  challenge_id: string;
  whatsapp_number_masked: string;
  whatsapp_verified: false;
}

export interface VerifySignupResponse {
  success: true;
  whatsapp_verified: true;
}

export interface SigninResponse {
  success: true;
  session: AuthSessionResponse;
}

export interface ForgotPasswordRequestResponse {
  success: true;
  message: string;
}

export interface ForgotPasswordVerifyResponse {
  success: true;
  reset_token: string;
  expires_in: number;
}

export interface ForgotPasswordResetResponse {
  success: true;
  session_revocation: {
    revoked: boolean;
    reason: string | null;
  };
}
