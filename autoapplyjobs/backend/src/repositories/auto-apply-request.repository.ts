import type { SupabaseClient } from '../clients/supabase.client';
import { ACTIVE_AUTO_APPLY_STATUSES, TABLES } from '../config/constants';
import type { AutoApplyRequestStatus } from '../config/constants';
import type {
  AutoApplyRequestRecord,
  AutoApplyRunSettings,
  AutoApplySummary,
  CompleteAutoApplyRequestInput,
  CreateAutoApplyRequestInput,
} from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

export interface AutoApplyRequestRepository {
  create(input: CreateAutoApplyRequestInput): Promise<AutoApplyRequestRecord>;
  findByRequestId(requestId: string): Promise<AutoApplyRequestRecord | null>;
  findByIdempotencyKey(
    studentId: string,
    idempotencyKey: string,
  ): Promise<AutoApplyRequestRecord | null>;
  findActiveByStudentId(studentId: string): Promise<AutoApplyRequestRecord[]>;
  countStartedSince(studentId: string, sinceIso: string): Promise<number>;
  complete(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord>;
  updateStatus(requestId: string, status: AutoApplyRequestStatus): Promise<void>;
}

interface RequestRow {
  request_id: string;
  student_id: string;
  status: string;
  idempotency_key: string;
  settings: AutoApplyRunSettings;
  summary: AutoApplySummary | null;
  error_code: string | null;
  started_at: string;
  finished_at: string | null;
}

const COLUMNS =
  'request_id, student_id, status, idempotency_key, settings, summary, error_code, started_at, finished_at';

function toRecord(row: RequestRow): AutoApplyRequestRecord {
  return {
    request_id: row.request_id,
    student_id: row.student_id,
    status: row.status as AutoApplyRequestStatus,
    idempotency_key: row.idempotency_key,
    settings: row.settings,
    summary: row.summary,
    error_code: row.error_code,
    started_at: row.started_at,
    finished_at: row.finished_at,
  };
}

export class SupabaseAutoApplyRequestRepository implements AutoApplyRequestRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async create(input: CreateAutoApplyRequestInput): Promise<AutoApplyRequestRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .insert(input)
      .select(COLUMNS)
      .single<RequestRow>();

    if (error || !data) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'createRequest', error } });
    }
    return toRecord(data);
  }

  async findByRequestId(requestId: string): Promise<AutoApplyRequestRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .select(COLUMNS)
      .eq('request_id', requestId)
      .maybeSingle<RequestRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findRequest', error } });
    }
    return data ? toRecord(data) : null;
  }

  async findByIdempotencyKey(
    studentId: string,
    idempotencyKey: string,
  ): Promise<AutoApplyRequestRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .select(COLUMNS)
      .eq('student_id', studentId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle<RequestRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findByIdempotencyKey', error } });
    }
    return data ? toRecord(data) : null;
  }

  async findActiveByStudentId(studentId: string): Promise<AutoApplyRequestRecord[]> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .select(COLUMNS)
      .eq('student_id', studentId)
      .in('status', [...ACTIVE_AUTO_APPLY_STATUSES])
      .returns<RequestRow[]>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findActiveRequests', error } });
    }
    return (data ?? []).map(toRecord);
  }

  async countStartedSince(studentId: string, sinceIso: string): Promise<number> {
    const { count, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .select('request_id', { count: 'exact', head: true })
      .eq('student_id', studentId)
      .gte('started_at', sinceIso);

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'countStartedSince', error } });
    }
    return count ?? 0;
  }

  async complete(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .update({
        status: input.status,
        summary: input.summary ?? null,
        error_code: input.error_code ?? null,
        finished_at: input.finished_at,
      })
      .eq('request_id', requestId)
      .select(COLUMNS)
      .single<RequestRow>();

    if (error || !data) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'completeRequest', error } });
    }
    return toRecord(data);
  }

  async updateStatus(requestId: string, status: AutoApplyRequestStatus): Promise<void> {
    const { error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .update({ status })
      .eq('request_id', requestId);

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'updateRequestStatus', error } });
    }
  }
}
