import type { AutoApplyRequestStatus } from '../config/constants';
import type { AutoApplyRequestRepository } from '../repositories/auto-apply-request.repository';
import type { StartAutoApplyInput } from '../schemas/auto-apply.schema';
import type {
  AutoApplyRequestRecord,
  AutoApplyRunSettings,
  AutoApplySettings,
  AutoApplySummary,
  StudentRecord,
} from '../types/auto-apply.types';
import type { N8nApplicationResult, N8nAutoApplyResponse } from '../types/n8n.types';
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
  applications: N8nApplicationResult[];
  /** True when an existing run was replayed via the idempotency key. */
  idempotent_replay?: boolean;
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
    const idempotencyKey = params.idempotencyKey ?? newIdempotencyKey();

    const existing = await this.deps.requests.findByIdempotencyKey(
      student.student_id,
      idempotencyKey,
    );
    if (existing) {
      return { ...toRunResponse(existing, []), idempotent_replay: true };
    }

    const active = await this.deps.requests.findActiveByStudentId(student.student_id);
    if (active.length >= this.options.maxConcurrentRunsPerStudent) {
      throw new AppError('RUN_ALREADY_ACTIVE', {
        internal: { student_id: student.student_id, active: active.length },
      });
    }

    const requestId = newRequestId();
    const startedAt = this.deps.clock.now();
    const record = await this.deps.requests.create({
      request_id: requestId,
      student_id: student.student_id,
      idempotency_key: idempotencyKey,
      settings,
      status: 'running',
      started_at: toIso(startedAt),
    });

    await this.deps.audit.record({
      event: 'auto_apply_started',
      request_id: requestId,
      student_id: student.student_id,
    });

    const payload = this.deps.n8nService.buildPayload(student.student_id, settings, requestId);

    try {
      const { response, durationMs } = await this.deps.n8nService.triggerStudentAutoApply(payload);
      const status = resolveStatus(response);
      const summary = toSummary(response);
      const finished = await this.deps.requests.complete(requestId, {
        status,
        summary,
        finished_at: toIso(this.deps.clock.now()),
      });

      await this.deps.audit.record({
        event: 'auto_apply_completed',
        request_id: requestId,
        student_id: student.student_id,
        status,
        submitted: summary.submitted,
        failed: summary.failed,
        duration_ms: durationMs,
      });

      return toRunResponse(finished, response.applications);
    } catch (error) {
      const appError = toAppError(error);
      await this.safeFail(record, appError.code);
      await this.deps.audit.record({
        event: 'auto_apply_failed',
        request_id: requestId,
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
    return record;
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
  applications: N8nApplicationResult[],
): AutoApplyRunResponse {
  return {
    success: record.status !== 'failed',
    request_id: record.request_id,
    status: record.status,
    started_at: record.started_at,
    finished_at: record.finished_at,
    summary: record.summary ?? EMPTY_SUMMARY,
    applications,
  };
}
