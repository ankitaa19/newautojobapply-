import type { ApplicationRepository } from '../repositories/application.repository';
import type { ListApplicationsQuery } from '../schemas/application.schema';
import type { ApplicationRecord, Paginated } from '../types/application.types';
import { AppError } from '../utils/errors';

export class ApplicationService {
  constructor(private readonly applications: ApplicationRepository) {}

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
