import type { AutoApplyRequestStatus } from '../config/constants';
import type { AutoApplyRequestRepository } from '../repositories/auto-apply-request.repository';
import type { StartAutoApplyInput } from '../schemas/auto-apply.schema';
import type {
  AutoApplyRequestRecord,
  AutoApplyRequestStateResponse,
  AutoApplyRunSettings,
  AutoApplySettings,
  AutoApplySummary,
  StudentRecord,
} from '../types/auto-apply.types';
import type { N8nAutoApplyResponse } from '../types/n8n.types';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';
import { AppError, toAppError } from '../utils/errors';
import { newIdempotencyKey, newRequestId } from '../utils/ids';
import type { AuditService } from './audit.service';
import type { AutoApplySettingsService } from './auto-apply-settings.service';
import type { N8nService } from './n8n.service';
import type { StudentService } from './student.service';

export interface AutoApplyServiceOptions {
  maxConcurrentRunsPerStudent: number;
  requireProfileReadiness: boolean;
  staleTimeoutMs: number;
}

export interface StartAutoApplyParams {
  student: StudentRecord;
  overrides: StartAutoApplyInput;
  idempotencyKey?: string;
}

export interface AutoApplyRunResponse {
  success: boolean;
  request_id: string;
  status: AutoApplyRequestStatus;
  started_at: string;
  finished_at: string | null;
  summary: AutoApplySummary;
  /** True when an existing run was replayed via the idempotency key. */
  idempotent_replay?: boolean;
}

export interface AutoApplyCallbackResponse {
  success: true;
  request_id: string;
  status: AutoApplyRequestStatus;
  idempotent_replay?: boolean;
}

export interface CancelAutoApplyResponse {
  success: true;
  request_id: string;
  status: AutoApplyRequestStatus;
  message: string;
  started_at: string;
  finished_at: string | null;
  summary: AutoApplySummary;
}

const EMPTY_SUMMARY: AutoApplySummary = {
  jobs_checked: 0,
  eligible_jobs: 0,
  above_threshold: 0,
  queued: 0,
  attempted: 0,
  submitted: 0,
  manual_action_required: 0,
  needs_review: 0,
  failed: 0,
  already_applied: 0,
};

export class AutoApplyService {
  constructor(
    private readonly deps: {
      requests: AutoApplyRequestRepository;
      settingsService: AutoApplySettingsService;
      studentService: StudentService;
      n8nService: N8nService;
      audit: AuditService;
      clock: Clock;
    },
    private readonly options: AutoApplyServiceOptions,
  ) {}

  async start(params: StartAutoApplyParams): Promise<AutoApplyRunResponse> {
    const { student, overrides } = params;
    const idempotencyKey = params.idempotencyKey ?? newIdempotencyKey();

    if (params.idempotencyKey) {
      const existing = await this.deps.requests.findByIdempotencyKey(
        student.student_id,
        idempotencyKey,
      );
      if (existing) {
        return { ...toRunResponse(existing), idempotent_replay: true };
      }
    }

    const storedSettings = await this.deps.settingsService.getForStudent(student);

    if (!storedSettings.enabled) {
      throw new AppError('AUTO_APPLY_DISABLED', {
        internal: { student_id: student.student_id },
      });
    }
    if (this.options.requireProfileReadiness) {
      this.deps.studentService.assertReady(student);
    }

    const settings = mergeSettings(storedSettings, overrides);

    const active = await this.refreshStaleRecords(
      await this.deps.requests.findActiveByStudentId(student.student_id),
    );
    if (active.length >= this.options.maxConcurrentRunsPerStudent) {
      throw new AppError('RUN_ALREADY_ACTIVE', {
        internal: { student_id: student.student_id, active: active.length },
      });
    }

    const requestId = newRequestId();
    const startedAt = this.deps.clock.now();
    const { record, created } = await this.deps.requests.createOrGetByIdempotencyKey({
      request_id: requestId,
      student_id: student.student_id,
      idempotency_key: idempotencyKey,
      settings,
      status: 'queued',
      started_at: toIso(startedAt),
    });

    if (!created) {
      return { ...toRunResponse(record), idempotent_replay: true };
    }

    await this.deps.audit.record({
      event: 'auto_apply_created',
      request_id: record.request_id,
      student_id: student.student_id,
      status: record.status,
    });

    const payload = this.deps.n8nService.buildPayload(
      student.student_id,
      settings,
      record.request_id,
    );

    try {
      const { durationMs } = await this.deps.n8nService.triggerStudentAutoApply(payload);

      await this.deps.audit.record({
        event: 'auto_apply_triggered',
        request_id: record.request_id,
        student_id: student.student_id,
        duration_ms: durationMs,
      });

      return toRunResponse(record);
    } catch (error) {
      const appError = toAppError(error);
      await this.safeFail(record, appError.code);
      await this.deps.audit.record({
        event: 'auto_apply_trigger_failed',
        request_id: record.request_id,
        student_id: student.student_id,
        code: appError.code,
      });
      throw appError;
    }
  }

  /** Status lookup, always scoped to the authenticated student. */
  async getRequestForStudent(
    studentId: string,
    requestId: string,
  ): Promise<AutoApplyRequestRecord> {
    const record = await this.deps.requests.findByRequestId(requestId);
    if (!record || record.student_id !== studentId) {
      // Same response for "missing" and "belongs to someone else" so run
      // existence cannot be probed across students.
      throw new AppError('NOT_FOUND', { message: 'Auto Apply request not found.' });
    }
    return this.refreshStaleRecord(record);
  }

  async cancelForStudent(
    studentId: string,
    requestId: string,
  ): Promise<CancelAutoApplyResponse> {
    const record = await this.deps.requests.findByRequestId(requestId);
    if (!record || record.student_id !== studentId) {
      throw new AppError('NOT_FOUND', { message: 'Auto Apply request not found.' });
    }

    const current = await this.refreshStaleRecord(record);
    if (isActiveStatus(current.status)) {
      const cancelled = await this.deps.requests.cancelActiveForStudent(
        requestId,
        studentId,
        toIso(this.deps.clock.now()),
      );
      if (cancelled) {
        await this.deps.audit.record({
          event: 'auto_apply_cancelled',
          request_id: requestId,
          student_id: studentId,
          status: cancelled.status,
        });
        return toCancelResponse(cancelled, 'Auto Apply stopped.');
      }
      const raced = await this.deps.requests.findByRequestId(requestId);
      if (!raced || raced.student_id !== studentId) {
        throw new AppError('NOT_FOUND', { message: 'Auto Apply request not found.' });
      }
      return toCancelResponse(raced, terminalCancelMessage(raced.status));
    }

    return toCancelResponse(current, terminalCancelMessage(current.status));
  }

  async getRequestStateForN8n(input: {
    request_id: string;
    student_id: string;
  }): Promise<AutoApplyRequestStateResponse> {
    const record = await this.deps.requests.findByRequestId(input.request_id);
    if (!record) {
      throw new AppError('NOT_FOUND', { message: 'Auto Apply request not found.' });
    }
    if (record.student_id !== input.student_id) {
      throw new AppError('FORBIDDEN');
    }

    let current = await this.refreshStaleRecord(record);
    if (current.status === 'queued') {
      const running = await this.deps.requests.markRunningIfQueued(
        current.request_id,
        current.student_id,
      );
      if (running) current = running;
      else {
        const latest = await this.deps.requests.findByRequestId(current.request_id);
        if (latest) current = latest;
      }
    }

    return toRequestStateResponse(current);
  }

  parseN8nResult(body: unknown): N8nAutoApplyResponse {
    return this.deps.n8nService.parseResult(body);
  }

  async auditCallbackReceived(event: {
    request_id: string;
    student_id: string;
  }): Promise<void> {
    await this.deps.audit.record({
      event: 'auto_apply_callback_received',
      request_id: event.request_id,
      student_id: event.student_id,
    });
  }

  async auditCallbackRejected(event: {
    request_id?: string;
    student_id?: string;
    code: string;
  }): Promise<void> {
    await this.deps.audit.record({
      event: 'auto_apply_callback_rejected',
      request_id: event.request_id,
      student_id: event.student_id,
      code: event.code,
    });
  }

  async completeFromN8nResult(result: N8nAutoApplyResponse): Promise<AutoApplyCallbackResponse> {
    const record = await this.deps.requests.findByRequestId(result.request_id);
    if (!record) {
      await this.deps.audit.record({
        event: 'auto_apply_callback_rejected',
        request_id: result.request_id,
        student_id: result.student_id,
        code: 'request_not_found',
      });
      throw new AppError('NOT_FOUND', { message: 'Auto Apply request not found.' });
    }
    if (record.student_id !== result.student_id) {
      await this.deps.audit.record({
        event: 'auto_apply_callback_rejected',
        request_id: result.request_id,
        student_id: result.student_id,
        code: 'student_id_mismatch',
      });
      throw new AppError('FORBIDDEN');
    }

    const status = resolveStatus(result);
    const summary = toSummary(result);
    const errorCode = result.success ? null : (result.failure_code ?? 'N8N_RUN_FAILED');
    const finishedAt = result.finished_at ?? toIso(this.deps.clock.now());

    if (record.status === 'cancelled') {
      await this.deps.audit.record({
        event: 'auto_apply_callback_ignored',
        request_id: record.request_id,
        student_id: record.student_id,
        status: record.status,
        attempted_status: status,
        code: 'request_cancelled',
      });
      return {
        success: true,
        request_id: record.request_id,
        status: record.status,
        idempotent_replay: true,
      };
    }

    if (isTerminalStatus(record.status)) {
      if (isSameTerminalResult(record, status, summary, errorCode)) {
        return {
          success: true,
          request_id: record.request_id,
          status: record.status,
          idempotent_replay: true,
        };
      }
      await this.deps.audit.record({
        event: 'auto_apply_callback_rejected',
        request_id: record.request_id,
        student_id: record.student_id,
        status: record.status,
        attempted_status: status,
        code: 'terminal_conflict',
      });
      throw new AppError('INVALID_REQUEST', {
        message: 'Auto Apply request already has a conflicting terminal result.',
      });
    }

    assertValidTransition(record.status, status);

    const updated = await this.deps.requests.completeActive(record.request_id, {
      status,
      summary,
      error_code: errorCode,
      finished_at: finishedAt,
    });

    if (!updated) {
      const latest = await this.deps.requests.findByRequestId(record.request_id);
      if (latest?.status === 'cancelled') {
        await this.deps.audit.record({
          event: 'auto_apply_callback_ignored',
          request_id: latest.request_id,
          student_id: latest.student_id,
          status: latest.status,
          attempted_status: status,
          code: 'request_cancelled_race',
        });
        return {
          success: true,
          request_id: latest.request_id,
          status: latest.status,
          idempotent_replay: true,
        };
      }
      throw new AppError('INVALID_REQUEST', {
        message: 'Auto Apply request is no longer active.',
      });
    }

    await this.deps.audit.record({
      event:
        status === 'partial_success'
          ? 'auto_apply_partial_success'
          : status === 'failed'
            ? 'auto_apply_failed'
            : 'auto_apply_completed',
      request_id: updated.request_id,
      student_id: updated.student_id,
      status,
      submitted: summary.submitted,
      failed: summary.failed,
    });

    return { success: true, request_id: updated.request_id, status: updated.status };
  }

  private async safeFail(record: AutoApplyRequestRecord, code: string): Promise<void> {
    try {
      await this.deps.requests.complete(record.request_id, {
        status: 'failed',
        error_code: code,
        finished_at: toIso(this.deps.clock.now()),
      });
    } catch {
      // Never mask the original failure with a bookkeeping error.
    }
  }

  private isStale(record: AutoApplyRequestRecord): boolean {
    if (!isActiveStatus(record.status)) return false;
    const started = Date.parse(record.started_at);
    if (!Number.isFinite(started)) return false;
    return this.deps.clock.now().getTime() - started >= this.options.staleTimeoutMs;
  }

  private async refreshStaleRecords(
    records: AutoApplyRequestRecord[],
  ): Promise<AutoApplyRequestRecord[]> {
    const refreshed = await Promise.all(records.map((record) => this.refreshStaleRecord(record)));
    return refreshed.filter((record) => isActiveStatus(record.status));
  }

  private async refreshStaleRecord(record: AutoApplyRequestRecord): Promise<AutoApplyRequestRecord> {
    if (!this.isStale(record)) return record;

    const failed = await this.deps.requests.completeActive(record.request_id, {
      status: 'failed',
      summary: record.summary ?? EMPTY_SUMMARY,
      error_code: 'AUTO_APPLY_STALE_TIMEOUT',
      finished_at: toIso(this.deps.clock.now()),
    });
    if (!failed) {
      return (await this.deps.requests.findByRequestId(record.request_id)) ?? record;
    }
    await this.deps.audit.record({
      event: 'auto_apply_stale_failed',
      request_id: failed.request_id,
      student_id: failed.student_id,
      status: failed.status,
    });
    return failed;
  }
}

export function mergeSettings(
  stored: AutoApplySettings,
  overrides: StartAutoApplyInput,
): AutoApplyRunSettings {
  return {
    match_threshold: overrides.match_threshold ?? stored.match_threshold,
    max_applications: overrides.max_applications ?? stored.max_applications,
    preferred_locations: overrides.preferred_locations ?? stored.preferred_locations,
    employment_types: overrides.employment_types ?? stored.employment_types,
    remote_preference: overrides.remote_preference ?? stored.remote_preference,
    minimum_salary: overrides.minimum_salary ?? stored.minimum_salary,
  };
}

export function resolveStatus(response: N8nAutoApplyResponse): AutoApplyRequestStatus {
  if (!response.success) return 'failed';
  return response.completed_with_errors ? 'partial_success' : 'completed';
}

export function isTerminalStatus(status: AutoApplyRequestStatus): boolean {
  return ['completed', 'partial_success', 'failed', 'cancelled'].includes(status);
}

export function isActiveStatus(status: AutoApplyRequestStatus): boolean {
  return ['created', 'queued', 'running'].includes(status);
}

export function assertValidTransition(
  from: AutoApplyRequestStatus,
  to: AutoApplyRequestStatus,
): void {
  const allowed: Record<AutoApplyRequestStatus, AutoApplyRequestStatus[]> = {
    created: ['queued', 'failed', 'cancelled'],
    queued: ['running', 'completed', 'partial_success', 'failed', 'cancelled'],
    running: ['completed', 'partial_success', 'failed', 'cancelled'],
    completed: [],
    partial_success: [],
    failed: [],
    cancelled: [],
  };
  if (!allowed[from].includes(to)) {
    throw new AppError('INVALID_REQUEST', {
      message: `Invalid Auto Apply status transition: ${from} to ${to}.`,
      internal: { from, to },
    });
  }
}

export function toSummary(response: N8nAutoApplyResponse): AutoApplySummary {
  return {
    jobs_checked: response.jobs_checked,
    eligible_jobs: response.eligible_jobs,
    above_threshold: response.above_threshold,
    queued: response.queued,
    attempted: response.attempted,
    submitted: response.submitted,
    manual_action_required: response.manual_action_required,
    needs_review: response.needs_review,
    failed: response.failed,
    already_applied: response.already_applied,
  };
}

export function toRunResponse(
  record: AutoApplyRequestRecord,
): AutoApplyRunResponse {
  return {
    success: record.status !== 'failed',
    request_id: record.request_id,
    status: record.status,
    started_at: record.started_at,
    finished_at: record.finished_at,
    summary: record.summary ?? EMPTY_SUMMARY,
  };
}

function isSameTerminalResult(
  record: AutoApplyRequestRecord,
  status: AutoApplyRequestStatus,
  summary: AutoApplySummary,
  errorCode: string | null,
): boolean {
  return (
    record.status === status &&
    JSON.stringify(record.summary ?? null) === JSON.stringify(summary) &&
    (record.error_code ?? null) === errorCode
  );
}

function toCancelResponse(record: AutoApplyRequestRecord, message: string): CancelAutoApplyResponse {
  return {
    success: true,
    request_id: record.request_id,
    status: record.status,
    message,
    started_at: record.started_at,
    finished_at: record.finished_at,
    summary: record.summary ?? EMPTY_SUMMARY,
  };
}

function terminalCancelMessage(status: AutoApplyRequestStatus): string {
  if (status === 'cancelled') return 'Auto Apply already stopped.';
  if (status === 'completed' || status === 'partial_success') return 'Auto Apply already finished.';
  if (status === 'failed') return 'Auto Apply already failed.';
  return 'Auto Apply state changed before it could be stopped.';
}

function toRequestStateResponse(record: AutoApplyRequestRecord): AutoApplyRequestStateResponse {
  return {
    success: true,
    request_id: record.request_id,
    student_id: record.student_id,
    status: record.status,
    active: isActiveStatus(record.status),
    terminal: isTerminalStatus(record.status),
    cancelled: record.status === 'cancelled',
    finished_at: record.finished_at,
  };
}
