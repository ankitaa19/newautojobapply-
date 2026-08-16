import type { SupabaseClient } from '../clients/supabase.client';
import { TABLES } from '../config/constants';
import type {
  JobDetail,
  JobListFilters,
  JobListItem,
  JobSort,
  JsonValue,
  PaginatedJobs,
} from '../types/job.types';
import { AppError } from '../utils/errors';

export interface JobRepository {
  listAvailable(filters: JobListFilters, nowIso: string): Promise<PaginatedJobs>;
  findById(id: string): Promise<JobDetail | null>;
  /** Looks up a job by its stable dedupe key - used by CampusPe Direct Apply. */
  findByDedupeKey(dedupeKey: string): Promise<JobDetail | null>;
}

interface JobListRow {
  id: number;
  job_id: string | null;
  dedupe_key: string;
  company_name: string | null;
  title: string | null;
  description: string | null;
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
  is_active: boolean | null;
  apply_supported: boolean | null;
  campuspe_direct: boolean | null;
}

interface JobDetailRow extends JobListRow {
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

const LIST_COLUMNS = [
  'id',
  'job_id',
  'dedupe_key',
  'company_name',
  'title',
  'description',
  'location',
  'city',
  'state',
  'country',
  'remote_status',
  'employment_type',
  'salary_min',
  'salary_max',
  'currency',
  'salary_period',
  'experience_min',
  'experience_max',
  'skills',
  'role_category',
  'department',
  'category',
  'job_url',
  'source_platform',
  'posted_at',
  'expires_at',
  'quality_score',
  'is_active',
  'apply_supported',
  'campuspe_direct',
].join(', ');

const DETAIL_COLUMNS = [
  LIST_COLUMNS,
  'responsibilities',
  'requirements',
  'team',
  'salary',
  'education',
  'graduation_years',
  'eligible_courses',
  'eligible_branches',
  'minimum_cgpa',
  'requires_login',
  'requires_mfa',
  'has_captcha',
  'has_assessment',
  'screening_questions',
  'blocker_check_status',
  'source_name',
  'source_job_id',
  'first_seen_at',
  'last_seen_at',
  'normalization_version',
  'enrichment_status',
  'enrichment_sources',
  'unknown_fields',
].join(', ');

const SEARCH_COLUMNS = [
  'title',
  'company_name',
  'description',
  'role_category',
  'department',
  'team',
  'category',
] as const;

function descriptionExcerpt(description: string | null): string | null {
  if (!description) return null;
  const normalized = description.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  return normalized.length > 220 ? `${normalized.slice(0, 217)}...` : normalized;
}

function toListItem(row: JobListRow): JobListItem {
  return {
    id: row.id,
    job_id: row.job_id ?? null,
    dedupe_key: row.dedupe_key,
    company_name: row.company_name ?? null,
    title: row.title ?? null,
    description_excerpt: descriptionExcerpt(row.description),
    location: row.location ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    country: row.country ?? null,
    remote_status: row.remote_status ?? null,
    employment_type: row.employment_type ?? null,
    salary_min: row.salary_min ?? null,
    salary_max: row.salary_max ?? null,
    currency: row.currency ?? null,
    salary_period: row.salary_period ?? null,
    experience_min: row.experience_min ?? null,
    experience_max: row.experience_max ?? null,
    skills: row.skills ?? null,
    role_category: row.role_category ?? null,
    department: row.department ?? null,
    category: row.category ?? null,
    job_url: row.job_url ?? null,
    source_platform: row.source_platform ?? null,
    posted_at: row.posted_at ?? null,
    expires_at: row.expires_at ?? null,
    quality_score: row.quality_score ?? null,
    is_active: row.is_active ?? false,
    apply_supported: row.apply_supported ?? false,
    campuspe_direct: row.campuspe_direct ?? false,
  };
}

function toDetail(row: JobDetailRow): JobDetail {
  return {
    ...toListItem(row),
    description: row.description ?? null,
    responsibilities: row.responsibilities ?? null,
    requirements: row.requirements ?? null,
    team: row.team ?? null,
    salary: row.salary ?? null,
    education: row.education ?? null,
    graduation_years: row.graduation_years ?? null,
    eligible_courses: row.eligible_courses ?? null,
    eligible_branches: row.eligible_branches ?? null,
    minimum_cgpa: row.minimum_cgpa ?? null,
    requires_login: row.requires_login ?? null,
    requires_mfa: row.requires_mfa ?? null,
    has_captcha: row.has_captcha ?? null,
    has_assessment: row.has_assessment ?? null,
    screening_questions: row.screening_questions ?? null,
    blocker_check_status: row.blocker_check_status ?? null,
    source_name: row.source_name ?? null,
    source_job_id: row.source_job_id ?? null,
    first_seen_at: row.first_seen_at ?? null,
    last_seen_at: row.last_seen_at ?? null,
    normalization_version: row.normalization_version ?? null,
    enrichment_status: row.enrichment_status ?? null,
    enrichment_sources: row.enrichment_sources ?? null,
    unknown_fields: row.unknown_fields ?? null,
  };
}

function ilikePattern(value: string): string {
  const sanitized = value.replace(/[%,()]/g, ' ').replace(/\s+/g, ' ').trim();
  return `%${sanitized}%`;
}

function applySort<T extends { order: (column: string, options?: object) => T }>(
  query: T,
  sort: JobSort,
): T {
  switch (sort) {
    case 'oldest':
      return query.order('posted_at', { ascending: true, nullsFirst: false }).order('id', {
        ascending: true,
      });
    case 'quality':
      return query.order('quality_score', { ascending: false, nullsFirst: false }).order('id', {
        ascending: true,
      });
    case 'company':
      return query.order('company_name', { ascending: true, nullsFirst: false }).order('id', {
        ascending: true,
      });
    case 'title':
      return query.order('title', { ascending: true, nullsFirst: false }).order('id', {
        ascending: true,
      });
    case 'newest':
    default:
      return query.order('posted_at', { ascending: false, nullsFirst: false }).order('id', {
        ascending: true,
      });
  }
}

export class SupabaseJobRepository implements JobRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listAvailable(filters: JobListFilters, nowIso: string): Promise<PaginatedJobs> {
    const from = (filters.page - 1) * filters.limit;
    const to = from + filters.limit - 1;

    let query = this.supabase
      .from(TABLES.jobs)
      .select(LIST_COLUMNS, { count: 'exact' })
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gte.${nowIso}`);

    if (filters.search) {
      const pattern = ilikePattern(filters.search);
      query = query.or(SEARCH_COLUMNS.map((column) => `${column}.ilike.${pattern}`).join(','));
    }
    if (filters.city) query = query.ilike('city', ilikePattern(filters.city));
    if (filters.state) query = query.ilike('state', ilikePattern(filters.state));
    if (filters.country) query = query.ilike('country', ilikePattern(filters.country));
    if (filters.location) query = query.ilike('location', ilikePattern(filters.location));
    if (filters.remote_status) query = query.eq('remote_status', filters.remote_status);
    if (filters.employment_type) query = query.eq('employment_type', filters.employment_type);
    if (filters.role_category) query = query.ilike('role_category', ilikePattern(filters.role_category));
    if (filters.department) query = query.ilike('department', ilikePattern(filters.department));
    if (filters.category) query = query.ilike('category', ilikePattern(filters.category));
    if (filters.experience_max !== undefined) {
      query = query.or(`experience_min.is.null,experience_min.lte.${filters.experience_max}`);
    }
    if (filters.minimum_salary !== undefined) {
      query = query.or(`salary_max.gte.${filters.minimum_salary},salary_min.gte.${filters.minimum_salary}`);
    }
    if (filters.skills && filters.skills.length > 0) query = query.overlaps('skills', filters.skills);

    const sorted = applySort(query, filters.sort);
    const { data, count, error } = await sorted.range(from, to).returns<JobListRow[]>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'listJobs', error } });
    }

    return {
      items: (data ?? []).map(toListItem),
      page: filters.page,
      limit: filters.limit,
      total: count ?? 0,
    };
  }

  async findById(id: string): Promise<JobDetail | null> {
    const { data, error } = await this.supabase
      .from(TABLES.jobs)
      .select(DETAIL_COLUMNS)
      .eq('id', id)
      .maybeSingle<JobDetailRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findJob', error } });
    }
    return data ? toDetail(data) : null;
  }

  async findByDedupeKey(dedupeKey: string): Promise<JobDetail | null> {
    const { data, error } = await this.supabase
      .from(TABLES.jobs)
      .select(DETAIL_COLUMNS)
      .eq('dedupe_key', dedupeKey)
      .maybeSingle<JobDetailRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findJobByDedupeKey', error } });
    }
    return data ? toDetail(data) : null;
  }
}
