import type { SupabaseClient } from '../clients/supabase.client';
import { TABLES } from '../config/constants';
import type {
  ApplicationListFilters,
  ApplicationRecord,
  Paginated,
} from '../types/application.types';
import { AppError } from '../utils/errors';

export interface ApplicationRepository {
  listForStudent(
    studentId: string,
    filters: ApplicationListFilters,
  ): Promise<Paginated<ApplicationRecord>>;
  findByIdForStudent(studentId: string, applicationId: string): Promise<ApplicationRecord | null>;
}

interface ApplicationRow {
  id: string;
  student_id: string;
  request_id: string | null;
  company_name: string | null;
  title: string | null;
  match_score: number | null;
  status: string;
  application_method: string | null;
  source_platform: string | null;
  external_application_id: string | null;
  failure_reason: string | null;
  applied_at: string | null;
  created_at: string;
}

const COLUMNS =
  'id, student_id, request_id, company_name, title, match_score, status, application_method, source_platform, external_application_id, failure_reason, applied_at, created_at';

function toRecord(row: ApplicationRow): ApplicationRecord {
  return { ...row };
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
      .eq('id', applicationId)
      .eq('student_id', studentId)
      .maybeSingle<ApplicationRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findApplication', error } });
    }
    return data ? toRecord(data) : null;
  }
}
