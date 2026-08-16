import type { SupabaseClient } from '../clients/supabase.client';
import { ACTIVE_AUTO_APPLY_STATUSES, TABLES } from '../config/constants';
import type { AutoApplyRequestStatus } from '../config/constants';
import type {
  AutoApplyRequestRecord,
  AutoApplyRunSettings,
  AutoApplySummary,
  CompleteAutoApplyRequestInput,
  CreateAutoApplyRequestInput,
  CreateAutoApplyRequestResult,
} from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

export interface AutoApplyRequestRepository {
  create(input: CreateAutoApplyRequestInput): Promise<AutoApplyRequestRecord>;
  createOrGetByIdempotencyKey(
    input: CreateAutoApplyRequestInput,
  ): Promise<CreateAutoApplyRequestResult>;
  findByRequestId(requestId: string): Promise<AutoApplyRequestRecord | null>;
  findByIdempotencyKey(
    studentId: string,
    idempotencyKey: string,
  ): Promise<AutoApplyRequestRecord | null>;
  findActiveByStudentId(studentId: string): Promise<AutoApplyRequestRecord[]>;
  complete(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord>;
  completeActive(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord | null>;
  cancelActiveForStudent(
    requestId: string,
    studentId: string,
    finishedAt: string,
  ): Promise<AutoApplyRequestRecord | null>;
  markRunningIfQueued(requestId: string, studentId: string): Promise<AutoApplyRequestRecord | null>;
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

function isPostgresUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === '23505');
}

function errorText(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const parts = ['message', 'details', 'hint']
    .map((key) => {
      const value = (error as Record<string, unknown>)[key];
      return typeof value === 'string' ? value : '';
    })
    .filter(Boolean);
  return parts.join(' ').toLowerCase();
}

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

  async createOrGetByIdempotencyKey(
    input: CreateAutoApplyRequestInput,
  ): Promise<CreateAutoApplyRequestResult> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .insert(input)
      .select(COLUMNS)
      .single<RequestRow>();

    if (!error && data) {
      return { record: toRecord(data), created: true };
    }

    if (isPostgresUniqueViolation(error)) {
      const text = errorText(error);
      if (text.includes('idempotency')) {
        const existing = await this.findByIdempotencyKey(
          input.student_id,
          input.idempotency_key,
        );
        if (existing) return { record: existing, created: false };
      }
      if (text.includes('active') || text.includes('concurrent')) {
        throw new AppError('RUN_ALREADY_ACTIVE', {
          internal: { student_id: input.student_id, constraint: text },
        });
      }
    }

    throw new AppError('DATABASE_ERROR', {
      internal: { op: 'createOrGetByIdempotencyKey', error },
    });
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

  async completeActive(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .update({
        status: input.status,
        summary: input.summary ?? null,
        error_code: input.error_code ?? null,
        finished_at: input.finished_at,
      })
      .eq('request_id', requestId)
      .in('status', [...ACTIVE_AUTO_APPLY_STATUSES])
      .select(COLUMNS)
      .maybeSingle<RequestRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'completeActiveRequest', error } });
    }
    return data ? toRecord(data) : null;
  }

  async cancelActiveForStudent(
    requestId: string,
    studentId: string,
    finishedAt: string,
  ): Promise<AutoApplyRequestRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .update({
        status: 'cancelled',
        error_code: null,
        finished_at: finishedAt,
      })
      .eq('request_id', requestId)
      .eq('student_id', studentId)
      .in('status', [...ACTIVE_AUTO_APPLY_STATUSES])
      .select(COLUMNS)
      .maybeSingle<RequestRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'cancelActiveRequest', error } });
    }
    return data ? toRecord(data) : null;
  }

  async markRunningIfQueued(
    requestId: string,
    studentId: string,
  ): Promise<AutoApplyRequestRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.autoApplyRequests)
      .update({ status: 'running' })
      .eq('request_id', requestId)
      .eq('student_id', studentId)
      .eq('status', 'queued')
      .select(COLUMNS)
      .maybeSingle<RequestRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'markRunningIfQueued', error } });
    }
    return data ? toRecord(data) : null;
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
