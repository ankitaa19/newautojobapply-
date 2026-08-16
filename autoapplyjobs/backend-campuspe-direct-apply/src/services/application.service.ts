import type { ApplicationRepository } from '../repositories/application.repository';
import type { ListApplicationsQuery } from '../schemas/application.schema';
import type {
  ApplicationRecord,
  DirectApplySubmissionInput,
  Paginated,
} from '../types/application.types';
import { AppError } from '../utils/errors';

export class ApplicationService {
  constructor(private readonly applications: ApplicationRepository) {}

  /** Thin passthrough - used by internal (n8n) endpoints for idempotency lookups. */
  async getByApplicationKey(applicationKey: string): Promise<ApplicationRecord | null> {
    return this.applications.findByApplicationKey(applicationKey);
  }

  /** Thin passthrough - defense-in-depth duplicate check independent of application_key. */
  async getActiveForStudentAndJob(
    studentId: string,
    jobDedupeKey: string,
  ): Promise<ApplicationRecord | null> {
    return this.applications.findActiveForStudentAndJob(studentId, jobDedupeKey);
  }

  /** Thin passthrough - idempotent upsert on `application_key`. */
  async recordSubmission(input: DirectApplySubmissionInput): Promise<ApplicationRecord> {
    return this.applications.upsertSubmission(input);
  }

  async listForStudent(
    studentId: string,
    query: ListApplicationsQuery,
  ): Promise<Paginated<ApplicationRecord>> {
    return this.applications.listForStudent(studentId, query);
  }

  async getForStudent(studentId: string, applicationId: string): Promise<ApplicationRecord> {
    const application = await this.applications.findByIdForStudent(studentId, applicationId);
    if (!application) {
      throw new AppError('NOT_FOUND', { message: 'Application not found.' });
    }
    return application;
  }
}
