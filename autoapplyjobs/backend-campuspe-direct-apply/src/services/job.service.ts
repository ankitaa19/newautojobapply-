import type { JobRepository } from '../repositories/job.repository';
import type { ListJobsQuery } from '../schemas/job.schema';
import type { JobDetail, PaginatedJobs } from '../types/job.types';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';
import { AppError } from '../utils/errors';

export class JobService {
  constructor(
    private readonly jobs: JobRepository,
    private readonly clock: Clock,
  ) {}

  async list(query: ListJobsQuery): Promise<PaginatedJobs> {
    return this.jobs.listAvailable(query, toIso(this.clock.now()));
  }

  /**
   * Raw lookup by dedupe key - callers are responsible for their own
   * active/expired/eligibility checks (used by CampusPe Direct Apply, which
   * needs to distinguish "not found" from "inactive" from "expired").
   */
  async getByDedupeKey(dedupeKey: string): Promise<JobDetail | null> {
    return this.jobs.findByDedupeKey(dedupeKey);
  }

  isExpired(job: JobDetail): boolean {
    return isExpired(job.expires_at, this.clock.now());
  }

  async getAvailableById(id: string): Promise<JobDetail> {
    const job = await this.jobs.findById(id);
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', { message: 'Job was not found.' });
    }
    if (!job.is_active || isExpired(job.expires_at, this.clock.now())) {
      throw new AppError('JOB_NO_LONGER_AVAILABLE', {
        message: 'Job is no longer available.',
      });
    }
    return job;
  }
}

function isExpired(expiresAt: string | null, now: Date): boolean {
  if (!expiresAt) return false;
  return Date.parse(expiresAt) < now.getTime();
}
