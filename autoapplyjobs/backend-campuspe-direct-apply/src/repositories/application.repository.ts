import type { SupabaseClient } from '../clients/supabase.client';
import { ACTIVE_APPLICATION_STATUSES, TABLES } from '../config/constants';
import type {
  ApplicationListFilters,
  ApplicationRecord,
  DirectApplySubmissionInput,
  Paginated,
} from '../types/application.types';
import { AppError } from '../utils/errors';

export interface ApplicationRepository {
  listForStudent(
    studentId: string,
    filters: ApplicationListFilters,
  ): Promise<Paginated<ApplicationRecord>>;
  findByIdForStudent(studentId: string, applicationId: string): Promise<ApplicationRecord | null>;
  /** Looks up the canonical row by its logical idempotency key. */
  findByApplicationKey(applicationKey: string): Promise<ApplicationRecord | null>;
  /**
   * Finds an existing application for this student+job pair whose status is
   * in `ACTIVE_APPLICATION_STATUSES` - used for defense-in-depth duplicate
   * protection independent of `application_key`.
   */
  findActiveForStudentAndJob(
    studentId: string,
    jobDedupeKey: string,
  ): Promise<ApplicationRecord | null>;
  /**
   * Idempotent upsert keyed on `application_key`, converging on the same
   * canonical row that n8n's `Save Application Result` node later writes to.
   */
  upsertSubmission(input: DirectApplySubmissionInput): Promise<ApplicationRecord>;
}

interface ApplicationRow {
  application_key: string;
  student_id: string;
  request_id: string | null;
  job_dedupe_key: string | null;
  company_name: string | null;
  title: string | null;
  job_url: string | null;
  match_score: number | null;
  status: string;
  submitted: boolean | null;
  application_method: string | null;
  source_platform: string | null;
  external_application_id: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
}

const COLUMNS =
  'application_key, student_id, request_id, job_dedupe_key, company_name, title, job_url, match_score, status, submitted, application_method, source_platform, external_application_id, failure_reason, created_at, updated_at, submitted_at';

function toRecord(row: ApplicationRow): ApplicationRecord {
  return { ...row, submitted: row.submitted ?? false };
}

export class SupabaseApplicationRepository implements ApplicationRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listForStudent(
    studentId: string,
    filters: ApplicationListFilters,
  ): Promise<Paginated<ApplicationRecord>> {
    const from = (filters.page - 1) * filters.limit;
    const to = from + filters.limit - 1;

    let query = this.supabase
      .from(TABLES.applications)
      .select(COLUMNS, { count: 'exact' })
      // Ownership scoping is applied first and is never optional.
      .eq('student_id', studentId);

    if (filters.status) query = query.eq('status', filters.status);
    if (filters.source_platform) query = query.eq('source_platform', filters.source_platform);
    if (filters.company) query = query.ilike('company_name', `%${filters.company}%`);
    if (filters.date_from) query = query.gte('created_at', filters.date_from);
    if (filters.date_to) query = query.lte('created_at', filters.date_to);

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to)
      .returns<ApplicationRow[]>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'listApplications', error } });
    }

    return {
      items: (data ?? []).map(toRecord),
      page: filters.page,
      limit: filters.limit,
      total: count ?? 0,
    };
  }

  async findByIdForStudent(
    studentId: string,
    applicationId: string,
  ): Promise<ApplicationRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.applications)
      .select(COLUMNS)
      .eq('application_key', applicationId)
      .eq('student_id', studentId)
      .maybeSingle<ApplicationRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findApplication', error } });
    }
    return data ? toRecord(data) : null;
  }

  async findByApplicationKey(applicationKey: string): Promise<ApplicationRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.applications)
      .select(COLUMNS)
      .eq('application_key', applicationKey)
      .maybeSingle<ApplicationRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', {
        internal: { op: 'findApplicationByKey', error },
      });
    }
    return data ? toRecord(data) : null;
  }

  async findActiveForStudentAndJob(
    studentId: string,
    jobDedupeKey: string,
  ): Promise<ApplicationRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.applications)
      .select(COLUMNS)
      .eq('student_id', studentId)
      .eq('job_dedupe_key', jobDedupeKey)
      .in('status', ACTIVE_APPLICATION_STATUSES)
      .limit(1)
      .maybeSingle<ApplicationRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', {
        internal: { op: 'findActiveApplicationForStudentAndJob', error },
      });
    }
    return data ? toRecord(data) : null;
  }

  async upsertSubmission(input: DirectApplySubmissionInput): Promise<ApplicationRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.applications)
      .upsert(
        {
          application_key: input.application_key,
          student_id: input.student_id,
          job_dedupe_key: input.job_dedupe_key,
          request_id: input.request_id,
          company_name: input.company_name,
          title: input.title,
          job_url: input.job_url,
          match_score: input.match_score,
          status: input.status,
          submitted: input.submitted,
          application_method: input.application_method,
          source_platform: input.source_platform,
          external_application_id: input.external_application_id,
          failure_reason: input.failure_reason,
          submitted_at: input.submitted_at,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'application_key' },
      )
      .select(COLUMNS)
      .maybeSingle<ApplicationRow>();

    if (error || !data) {
      throw new AppError('PERSISTENCE_FAILURE', {
        internal: { op: 'upsertApplicationSubmission', error, application_key: input.application_key },
      });
    }
    return toRecord(data);
  }
}
