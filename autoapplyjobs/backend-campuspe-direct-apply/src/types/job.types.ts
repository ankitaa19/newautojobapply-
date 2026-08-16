export type JobSort = 'newest' | 'oldest' | 'quality' | 'company' | 'title';

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface JobListFilters {
  page: number;
  limit: number;
  sort: JobSort;
  search?: string;
  city?: string;
  state?: string;
  country?: string;
  location?: string;
  remote_status?: string;
  employment_type?: string;
  role_category?: string;
  department?: string;
  category?: string;
  experience_max?: number;
  minimum_salary?: number;
  skills?: string[];
}

export interface JobListItem {
  id: number;
  job_id: string | null;
  dedupe_key: string;
  company_name: string | null;
  title: string | null;
  description_excerpt: string | null;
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
  is_active: boolean;
  apply_supported: boolean;
  campuspe_direct: boolean;
}

export interface JobDetail extends Omit<JobListItem, 'description_excerpt'> {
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
  screening_questions: JsonValue;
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

export interface PaginatedJobs {
  items: JobListItem[];
  page: number;
  limit: number;
  total: number;
}
