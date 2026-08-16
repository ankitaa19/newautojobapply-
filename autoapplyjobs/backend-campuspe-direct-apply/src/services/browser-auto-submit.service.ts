import { isIP } from 'node:net';

import type { ApplicationService } from './application.service';
import type { JobService } from './job.service';
import type { StudentService } from './student.service';
import type { AutoApplyRequestRepository } from '../repositories/auto-apply-request.repository';
import {
  isConsistentBrowserApplicationKey,
  type BrowserAutoSubmitRequest,
} from '../schemas/browser-auto-submit.schema';
import type { StudentRecord } from '../types/auto-apply.types';
import type { JobDetail } from '../types/job.types';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';
import { AppError } from '../utils/errors';

export type BrowserAutoSubmitStatus =
  | 'submitted'
  | 'already_applied'
  | 'manual_action_required'
  | 'needs_review'
  | 'failed'
  | 'cancelled';

export interface BrowserExecutorResult {
  status: BrowserAutoSubmitStatus;
  submitted: boolean;
  confirmed: boolean;
  external_application_id?: string | null;
  failure_reason?: string | null;
  evidence?: string | null;
}

export interface BrowserExecutor {
  submit(input: {
    payload: BrowserAutoSubmitRequest;
    job: JobDetail;
    student: StudentRecord;
    targetUrl: string;
  }): Promise<BrowserExecutorResult>;
}

export interface BrowserAutoSubmitResult {
  submitted: boolean;
  status: BrowserAutoSubmitStatus;
  application_id: string;
  external_application_id: string | null;
  confirmed: boolean;
  failure_reason: string | null;
  submitted_at: string | null;
  idempotent_replay?: boolean;
}

const TERMINAL_IDEMPOTENT_STATUSES = new Set<BrowserAutoSubmitStatus>([
  'submitted',
  'already_applied',
]);

function blockerReason(job: JobDetail): string | null {
  if (job.has_captcha === true) return 'captcha_or_antibot';
  if (job.requires_mfa === true) return 'mfa_required';
  if (job.requires_login === true) return 'login_required';
  if (job.has_assessment === true) return 'assessment_required';
  return null;
}

function isPrivateIp(hostname: string): boolean {
  const version = isIP(hostname);
  if (version === 0) return false;

  if (version === 4) {
    const parts = hostname.split('.').map(Number);
    const [a, b] = parts;
    return (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0
    );
  }

  const normalized = hostname.toLowerCase();
  return (
    normalized === '::1' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80:') ||
    normalized === '::'
  );
}

export function validatePublicApplicationUrl(
  value: string | null | undefined,
  options: { allowLocalhost?: boolean } = {},
): string {
  if (!value) {
    throw new AppError('INVALID_REQUEST', { message: 'Job does not have an application URL.' });
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new AppError('INVALID_REQUEST', { message: 'Job application URL is invalid.' });
  }

  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new AppError('INVALID_REQUEST', { message: 'Job application URL protocol is unsupported.' });
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocalHost =
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '127.0.0.1' ||
    hostname === '::1';

  if (
    (!options.allowLocalhost || !isLocalHost) &&
    (isLocalHost ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      isPrivateIp(hostname))
  ) {
    throw new AppError('INVALID_REQUEST', { message: 'Job application URL is not public.' });
  }

  parsed.hash = '';
  return parsed.toString();
}

export class DisabledBrowserExecutor implements BrowserExecutor {
  async submit(): Promise<BrowserExecutorResult> {
    return {
      status: 'needs_review',
      submitted: false,
      confirmed: false,
      failure_reason: 'browser_executor_not_configured',
    };
  }
}

export class BrowserAutoSubmitService {
  constructor(
    private readonly deps: {
      studentService: StudentService;
      jobService: JobService;
      applicationService: ApplicationService;
      requests: AutoApplyRequestRepository;
      clock: Clock;
      allowLocalhostApplicationUrls?: boolean;
    },
    private readonly executor: BrowserExecutor,
  ) {}

  async apply(payload: BrowserAutoSubmitRequest): Promise<BrowserAutoSubmitResult> {
    if (!isConsistentBrowserApplicationKey(payload)) {
      throw new AppError('INVALID_REQUEST', {
        message: 'application_key does not match student_id:job_dedupe_key.',
        internal: { application_key: payload.application_key },
      });
    }

    const request = await this.deps.requests.findByRequestId(payload.request_id);
    if (!request || request.student_id !== payload.student_id) {
      throw new AppError('INVALID_REQUEST', { message: 'Auto Apply request was not found.' });
    }
    if (request.status === 'cancelled') {
      return this.record(payload, null, {
        status: 'cancelled',
        submitted: false,
        failureReason: 'request_cancelled',
      });
    }

    const student = await this.deps.studentService.getByStudentId(payload.student_id);
    if (!student) throw new AppError('STUDENT_NOT_FOUND', { internal: { student_id: payload.student_id } });

    const job = await this.deps.jobService.getByDedupeKey(payload.job_dedupe_key);
    if (!job) throw new AppError('JOB_NOT_FOUND', { internal: { job_dedupe_key: payload.job_dedupe_key } });
    if (!job.is_active) throw new AppError('JOB_INACTIVE', { internal: { job_dedupe_key: payload.job_dedupe_key } });
    if (this.deps.jobService.isExpired(job)) {
      throw new AppError('JOB_EXPIRED', { internal: { job_dedupe_key: payload.job_dedupe_key } });
    }

    const existingByKey = await this.deps.applicationService.getByApplicationKey(payload.application_key);
    if (
      existingByKey &&
      (existingByKey.submitted === true ||
        TERMINAL_IDEMPOTENT_STATUSES.has(existingByKey.status as BrowserAutoSubmitStatus))
    ) {
      const status: BrowserAutoSubmitStatus =
        existingByKey.status === 'already_applied' ? 'already_applied' : 'submitted';
      return {
        submitted: existingByKey.submitted,
        status,
        application_id: existingByKey.application_key,
        external_application_id: existingByKey.external_application_id,
        confirmed: existingByKey.submitted && existingByKey.status === 'submitted',
        failure_reason: existingByKey.failure_reason,
        submitted_at: existingByKey.submitted_at,
        idempotent_replay: true,
      };
    }

    // Prior needs_review / failed / manual_action_required rows are eligible for
    // a conservative retry because they are not in ACTIVE_APPLICATION_STATUSES.
    // Confirmed submitted / already_applied results never retry (handled above).

    const activeForJob = await this.deps.applicationService.getActiveForStudentAndJob(
      payload.student_id,
      payload.job_dedupe_key,
    );
    if (activeForJob) {
      return this.record(payload, job, {
        status: 'already_applied',
        submitted: false,
        externalApplicationId: activeForJob.external_application_id,
        failureReason: 'active_application_exists',
      });
    }

    const blocker = blockerReason(job);
    if (blocker) {
      return this.record(payload, job, {
        status: 'manual_action_required',
        submitted: false,
        failureReason: blocker,
      });
    }

    if (!student.full_name || !student.email) {
      return this.record(payload, job, {
        status: 'needs_review',
        submitted: false,
        failureReason: 'missing_profile_data',
      });
    }

    const targetUrl = validatePublicApplicationUrl(job.job_url ?? payload.job.job_url, {
      allowLocalhost: this.deps.allowLocalhostApplicationUrls === true,
    });

    try {
      const result = await this.executor.submit({ payload, job, student, targetUrl });
      const confirmedSubmission =
        result.status === 'submitted' && result.submitted === true && result.confirmed === true;

      return this.record(payload, job, {
        status: confirmedSubmission ? 'submitted' : result.status,
        submitted: confirmedSubmission,
        externalApplicationId: confirmedSubmission ? result.external_application_id ?? null : null,
        failureReason: confirmedSubmission ? null : result.failure_reason ?? 'not_confirmed',
      });
    } catch (cause) {
      return this.record(payload, job, {
        status: 'failed',
        submitted: false,
        failureReason: cause instanceof AppError ? cause.code.toLowerCase() : 'browser_executor_error',
      });
    }
  }

  private async record(
    payload: BrowserAutoSubmitRequest,
    job: JobDetail | null,
    outcome: {
      status: BrowserAutoSubmitStatus;
      submitted: boolean;
      externalApplicationId?: string | null;
      failureReason?: string | null;
    },
  ): Promise<BrowserAutoSubmitResult> {
    const nowIso = toIso(this.deps.clock.now());
    const submitted = outcome.status === 'submitted' && outcome.submitted === true;
    const record = await this.deps.applicationService.recordSubmission({
      application_key: payload.application_key,
      student_id: payload.student_id,
      job_dedupe_key: payload.job_dedupe_key,
      request_id: payload.request_id,
      company_name: job?.company_name ?? payload.job.company_name ?? null,
      title: job?.title ?? payload.job.title ?? null,
      job_url: job?.job_url ?? payload.job.job_url ?? null,
      match_score: payload.job.match_score ?? null,
      status: outcome.status,
      submitted,
      application_method: 'browser_auto_submit',
      source_platform: job?.source_platform ?? payload.job.source_platform ?? null,
      external_application_id: outcome.externalApplicationId ?? null,
      failure_reason: outcome.failureReason ?? null,
      submitted_at: submitted ? nowIso : null,
    });

    return {
      submitted,
      status: outcome.status,
      application_id: record.application_key,
      external_application_id: record.external_application_id,
      confirmed: submitted,
      failure_reason: record.failure_reason,
      submitted_at: record.submitted_at,
    };
  }
}
