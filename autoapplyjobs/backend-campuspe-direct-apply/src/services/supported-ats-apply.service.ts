import type { ApplicationService } from './application.service';
import type { JobService } from './job.service';
import type { StudentService } from './student.service';
import {
  isConsistentSupportedAtsApplicationKey,
  type SupportedAtsApplyRequest,
} from '../schemas/supported-ats-apply.schema';
import type { StudentRecord } from '../types/auto-apply.types';
import type { JobDetail } from '../types/job.types';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';
import { AppError } from '../utils/errors';

export type SupportedAtsStatus =
  | 'submitted'
  | 'already_applied'
  | 'needs_review'
  | 'manual_action_required'
  | 'failed';

export interface SupportedAtsApplyResult {
  submitted: boolean;
  status: SupportedAtsStatus;
  application_id: string;
  external_application_id: string | null;
  confirmed: boolean;
  provider: string | null;
  provider_detected: boolean;
  failure_reason: string | null;
  submitted_at: string | null;
  idempotent_replay?: boolean;
}

export interface SupportedAtsAdapterResult {
  status: SupportedAtsStatus;
  submitted: boolean;
  external_application_id?: string | null;
  failure_reason?: string | null;
}

export interface SupportedAtsAdapter {
  readonly provider: string;
  readonly requiresResumeUrl?: boolean;
  submit(input: {
    payload: SupportedAtsApplyRequest;
    job: JobDetail;
    student: StudentRecord;
    provider: string;
  }): Promise<SupportedAtsAdapterResult>;
}

const PROVIDER_ALIASES: Record<string, string> = {
  greenhouse: 'greenhouse',
  lever: 'lever',
  ashby: 'ashby',
  smartrecruiters: 'smartrecruiters',
};

const REPLAYABLE_STATUSES = new Set<SupportedAtsStatus>([
  'submitted',
  'already_applied',
  'needs_review',
  'manual_action_required',
  'failed',
]);

function normalizeToken(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/^=+/, '')
    .toLowerCase();
}

export function detectSupportedAtsProvider(input: {
  sourcePlatform?: string | null;
  providerHint?: string | null;
  jobUrl?: string | null;
}): string | null {
  const candidates = [input.providerHint, input.sourcePlatform]
    .map(normalizeToken)
    .filter(Boolean);

  for (const candidate of candidates) {
    const direct = PROVIDER_ALIASES[candidate];
    if (direct) return direct;
  }

  if (input.jobUrl) {
    try {
      const host = new URL(input.jobUrl).host.toLowerCase();
      if (host.includes('greenhouse.io')) return 'greenhouse';
      if (host === 'jobs.lever.co' || host.endsWith('.lever.co')) return 'lever';
      if (host === 'jobs.ashbyhq.com' || host.endsWith('.ashbyhq.com')) return 'ashby';
      if (host.includes('smartrecruiters.com')) return 'smartrecruiters';
    } catch {
      return null;
    }
  }

  return null;
}

function blockerReason(job: JobDetail): string | null {
  if (job.has_captcha === true) return 'captcha_or_antibot';
  if (job.requires_mfa === true) return 'mfa_required';
  if (job.requires_login === true) return 'login_required';
  if (job.has_assessment === true) return 'assessment_required';
  return null;
}

export class SupportedAtsApplyService {
  private readonly adapters: Map<string, SupportedAtsAdapter>;

  constructor(
    private readonly deps: {
      studentService: StudentService;
      jobService: JobService;
      applicationService: ApplicationService;
      clock: Clock;
    },
    adapters: SupportedAtsAdapter[] = [],
  ) {
    this.adapters = new Map(adapters.map((adapter) => [adapter.provider, adapter]));
  }

  async apply(payload: SupportedAtsApplyRequest): Promise<SupportedAtsApplyResult> {
    if (!isConsistentSupportedAtsApplicationKey(payload)) {
      throw new AppError('INVALID_REQUEST', {
        message: 'application_key does not match student_id:job_dedupe_key.',
        internal: { application_key: payload.application_key },
      });
    }

    const student = await this.deps.studentService.getByStudentId(payload.student_id);
    if (!student) {
      throw new AppError('STUDENT_NOT_FOUND', {
        internal: { student_id: payload.student_id },
      });
    }

    const job = await this.deps.jobService.getByDedupeKey(payload.job_dedupe_key);
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', {
        internal: { job_dedupe_key: payload.job_dedupe_key },
      });
    }
    if (!job.is_active) {
      throw new AppError('JOB_INACTIVE', { internal: { job_dedupe_key: payload.job_dedupe_key } });
    }
    if (this.deps.jobService.isExpired(job)) {
      throw new AppError('JOB_EXPIRED', { internal: { job_dedupe_key: payload.job_dedupe_key } });
    }

    const existingByKey = await this.deps.applicationService.getByApplicationKey(
      payload.application_key,
    );
    if (existingByKey) {
      const provider = detectSupportedAtsProvider({
        providerHint: payload.provider_hint,
        sourcePlatform: job.source_platform ?? payload.source_platform,
        jobUrl: job.job_url ?? payload.job.job_url,
      });
      const status = REPLAYABLE_STATUSES.has(existingByKey.status as SupportedAtsStatus)
        ? (existingByKey.status as SupportedAtsStatus)
        : 'needs_review';
      return {
        submitted: existingByKey.submitted,
        status,
        application_id: existingByKey.application_key,
        external_application_id: existingByKey.external_application_id,
        confirmed: existingByKey.submitted && existingByKey.status === 'submitted',
        provider,
        provider_detected: Boolean(provider),
        failure_reason: existingByKey.failure_reason,
        submitted_at: existingByKey.submitted_at,
        idempotent_replay: true,
      };
    }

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

    const provider = detectSupportedAtsProvider({
      providerHint: payload.provider_hint,
      sourcePlatform: job.source_platform ?? payload.source_platform,
      jobUrl: job.job_url ?? payload.job.job_url,
    });

    if (payload.capability_verified !== true || job.apply_supported !== true || job.campuspe_direct) {
      return this.record(payload, job, {
        status: 'needs_review',
        submitted: false,
        provider,
        failureReason: 'supported_ats_not_verified',
      });
    }

    if (!provider) {
      return this.record(payload, job, {
        status: 'needs_review',
        submitted: false,
        failureReason: 'unsupported_provider',
      });
    }

    const adapter = this.adapters.get(provider);
    if (!adapter) {
      return this.record(payload, job, {
        status: 'needs_review',
        submitted: false,
        provider,
        failureReason: 'provider_not_configured',
      });
    }

    if (!student.full_name || !student.email) {
      return this.record(payload, job, {
        status: 'needs_review',
        submitted: false,
        provider,
        failureReason: 'missing_profile_data',
      });
    }

    if (adapter.requiresResumeUrl && !payload.student?.resume_url) {
      return this.record(payload, job, {
        status: 'needs_review',
        submitted: false,
        provider,
        failureReason: 'missing_resume_url',
      });
    }

    try {
      const result = await adapter.submit({ payload, job, student, provider });
      return this.record(payload, job, {
        status: result.status,
        submitted: result.status === 'submitted' && result.submitted === true,
        provider,
        externalApplicationId: result.external_application_id ?? null,
        failureReason: result.failure_reason ?? null,
      });
    } catch (cause) {
      return this.record(payload, job, {
        status: 'failed',
        submitted: false,
        provider,
        failureReason: cause instanceof AppError && cause.code === 'N8N_TIMEOUT'
          ? 'provider_timeout'
          : 'provider_error',
      });
    }
  }

  private async record(
    payload: SupportedAtsApplyRequest,
    job: JobDetail,
    outcome: {
      status: SupportedAtsStatus;
      submitted: boolean;
      provider?: string | null;
      externalApplicationId?: string | null;
      failureReason?: string | null;
    },
  ): Promise<SupportedAtsApplyResult> {
    const nowIso = toIso(this.deps.clock.now());
    const submitted = outcome.status === 'submitted' && outcome.submitted === true;
    const record = await this.deps.applicationService.recordSubmission({
      application_key: payload.application_key,
      student_id: payload.student_id,
      job_dedupe_key: payload.job_dedupe_key,
      request_id: payload.request_id,
      company_name: job.company_name,
      title: job.title,
      job_url: job.job_url,
      match_score: payload.job.match_score ?? null,
      status: outcome.status,
      submitted,
      application_method: 'supported_ats',
      source_platform: job.source_platform,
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
      provider: outcome.provider ?? null,
      provider_detected: Boolean(outcome.provider),
      failure_reason: record.failure_reason,
      submitted_at: record.submitted_at,
    };
  }
}
