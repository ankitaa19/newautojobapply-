export interface ApplicationRecord {
  id: string;
  student_id: string;
  request_id: string | null;
  company_name: string | null;
  title: string | null;
  match_score: number | null;
  /** Kept as a string so new workflow statuses do not break the API. */
  status: string;
  application_method: string | null;
  source_platform: string | null;
  external_application_id: string | null;
  failure_reason: string | null;
  applied_at: string | null;
  created_at: string;
}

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
