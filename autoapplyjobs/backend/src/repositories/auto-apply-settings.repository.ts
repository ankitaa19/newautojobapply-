import type { SupabaseClient } from '../clients/supabase.client';
import { TABLES } from '../config/constants';
import type { AutoApplySettings } from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

export interface AutoApplySettingsRepository {
  findByStudentId(studentId: string): Promise<AutoApplySettings | null>;
  upsert(studentId: string, settings: AutoApplySettings): Promise<AutoApplySettings>;
}

interface SettingsRow {
  student_id: string;
  enabled: boolean | null;
  match_threshold: number | null;
  max_applications: number | null;
  preferred_locations: string[] | null;
  employment_types: string[] | null;
  remote_preference: string | null;
  minimum_salary: number | null;
}

const COLUMNS =
  'student_id, enabled, match_threshold, max_applications, preferred_locations, employment_types, remote_preference, minimum_salary';

export class SupabaseAutoApplySettingsRepository implements AutoApplySettingsRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findByStudentId(studentId: string): Promise<AutoApplySettings | null> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplySettings)
      .select(COLUMNS)
      .eq('student_id', studentId)
      .maybeSingle<SettingsRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findSettings', error } });
    }
    if (!data) return null;

    return {
      enabled: data.enabled ?? false,
      match_threshold: data.match_threshold ?? 75,
      max_applications: data.max_applications ?? 20,
      preferred_locations: data.preferred_locations ?? [],
      employment_types: (data.employment_types ?? []) as AutoApplySettings['employment_types'],
      remote_preference: (data.remote_preference ??
        'any') as AutoApplySettings['remote_preference'],
      minimum_salary: data.minimum_salary,
    };
  }

  async upsert(studentId: string, settings: AutoApplySettings): Promise<AutoApplySettings> {
    const { error } = await this.supabase
      .from(TABLES.autoApplySettings)
      .upsert({ student_id: studentId, ...settings, updated_at: new Date().toISOString() }, {
        onConflict: 'student_id',
      });

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'upsertSettings', error } });
    }
    return settings;
  }
}
