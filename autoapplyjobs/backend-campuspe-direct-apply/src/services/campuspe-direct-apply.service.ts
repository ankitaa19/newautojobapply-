import type { ApplicationService } from './application.service';
import type { JobService } from './job.service';
import type { StudentService } from './student.service';
import {
  isConsistentApplicationKey,
  type CampuspeDirectApplyRequest,
} from '../schemas/campuspe-direct-apply.schema';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';
import { AppError } from '../utils/errors';

export interface CampuspeDirectApplyResult {
  submitted: true;
  status: 'submitted';
  application_id: string;
  external_application_id: string | null;
  confirmed: true;
  /** True when this call replayed a prior successful submission rather than writing a new one. */
  idempotent_replay?: boolean;
}

/**
 * CampusPe Direct Apply is CampusPe's own application channel: there is no
 * third-party ATS to call out to. "Applying" here means independently
 * re-validating the student/job/eligibility and durably recording exactly
 * one canonical `campuspe_applications` row - persistence success IS
 * submission success.
 */
export class CampuspeDirectApplyService {
  constructor(
    private readonly deps: {
      studentService: StudentService;
      jobService: JobService;
      applicationService: ApplicationService;
      clock: Clock;
    },
  ) {}

  async apply(payload: CampuspeDirectApplyRequest): Promise<CampuspeDirectApplyResult> {
    if (!isConsistentApplicationKey(payload)) {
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

    // Re-read the job independently - never trust n8n's flags for the
    // authorization-relevant fields (is_active, expires_at, campuspe_direct).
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
    if (!job.campuspe_direct) {
      throw new AppError('NOT_CAMPUSPE_DIRECT', {
        internal: { job_dedupe_key: payload.job_dedupe_key },
      });
    }

    // A) Same application_key already submitted -> idempotent replay, never
    // create a second row.
    const existingByKey = await this.deps.applicationService.getByApplicationKey(
      payload.application_key,
    );
    if (existingByKey?.submitted) {
      return {
        submitted: true,
        status: 'submitted',
        application_id: existingByKey.application_key,
        external_application_id: existingByKey.external_application_id,
        confirmed: true,
        idempotent_replay: true,
      };
    }

    // B) A different active application already exists for this student+job
    // pair (defense in depth independent of the application_key shape).
    const activeForJob = await this.deps.applicationService.getActiveForStudentAndJob(
      payload.student_id,
      payload.job_dedupe_key,
    );
    if (activeForJob && activeForJob.application_key !== payload.application_key) {
      throw new AppError('ALREADY_APPLIED', {
        internal: {
          student_id: payload.student_id,
          job_dedupe_key: payload.job_dedupe_key,
          existing_application_key: activeForJob.application_key,
        },
      });
    }

    // C) Otherwise, create/update the canonical row exactly once.
    const nowIso = toIso(this.deps.clock.now());
    const record = await this.deps.applicationService.recordSubmission({
      application_key: payload.application_key,
      student_id: payload.student_id,
      job_dedupe_key: payload.job_dedupe_key,
      request_id: payload.request_id,
      company_name: job.company_name,
      title: job.title,
      job_url: job.job_url,
      match_score: payload.job.match_score ?? null,
      status: 'submitted',
      submitted: true,
      application_method: 'campuspe_direct',
      source_platform: job.source_platform,
      external_application_id: null,
      failure_reason: null,
      submitted_at: nowIso,
    });

    return {
      submitted: true,
      status: 'submitted',
      application_id: record.application_key,
      external_application_id: record.external_application_id,
      confirmed: true,
    };
  }
}
