import type {
  AutoApplyRequestStatus,
  EmploymentType,
  RemotePreference,
} from '../config/constants';

export interface AutoApplySettings {
  enabled: boolean;
  match_threshold: number;
  max_applications: number;
  preferred_locations: string[];
  employment_types: EmploymentType[];
  remote_preference: RemotePreference;
  minimum_salary: number | null;
}

/** Per-run overrides accepted from the frontend (never includes student_id). */
export type AutoApplyRunSettings = Omit<AutoApplySettings, 'enabled'>;

export interface StudentRecord {
  student_id: string;
  auth_user_id: string | null;
  full_name: string | null;
  email: string | null;
  whatsapp_number: string | null;
  whatsapp_verified_at: string | null;
  whatsapp_opt_in: boolean;
  auto_apply_enabled: boolean;
  resume_text: string | null;
  skills: string[];
  education: string | null;
  experience: string | null;
  preferred_roles: string[];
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

export interface AutoApplyRequestRecord {
  request_id: string;
  student_id: string;
  status: AutoApplyRequestStatus;
  idempotency_key: string;
  settings: AutoApplyRunSettings;
  summary: AutoApplySummary | null;
  error_code: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface AutoApplyRequestStateResponse {
  success: true;
  request_id: string;
  student_id: string;
  status: AutoApplyRequestStatus;
  active: boolean;
  terminal: boolean;
  cancelled: boolean;
  finished_at: string | null;
}

export interface CreateAutoApplyRequestInput {
  request_id: string;
  student_id: string;
  idempotency_key: string;
  settings: AutoApplyRunSettings;
  status: AutoApplyRequestStatus;
  started_at: string;
}

export interface CompleteAutoApplyRequestInput {
  status: AutoApplyRequestStatus;
  summary?: AutoApplySummary | null;
  error_code?: string | null;
  finished_at: string;
}

export interface CreateAutoApplyRequestResult {
  record: AutoApplyRequestRecord;
  created: boolean;
}
