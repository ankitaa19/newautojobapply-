import type { AutoApplySettingsRepository } from '../repositories/auto-apply-settings.repository';
import type { UpdateAutoApplySettingsInput } from '../schemas/settings.schema';
import type { AutoApplySettings, StudentRecord } from '../types/auto-apply.types';

export const DEFAULT_AUTO_APPLY_SETTINGS: AutoApplySettings = {
  enabled: false,
  match_threshold: 75,
  max_applications: 20,
  preferred_locations: [],
  employment_types: [],
  remote_preference: 'any',
  minimum_salary: null,
};

export class AutoApplySettingsService {
  constructor(private readonly repository: AutoApplySettingsRepository) {}

  /**
   * Stored settings, falling back to defaults. `enabled` also honours the
   * student row flag so a disabled account can never run Auto Apply.
   */
  async getForStudent(student: StudentRecord): Promise<AutoApplySettings> {
    const stored = await this.repository.findByStudentId(student.student_id);
    if (!stored) {
      return { ...DEFAULT_AUTO_APPLY_SETTINGS, enabled: student.auto_apply_enabled };
    }
    return { ...stored, enabled: stored.enabled && student.auto_apply_enabled };
  }

  async update(studentId: string, input: UpdateAutoApplySettingsInput): Promise<AutoApplySettings> {
    return this.repository.upsert(studentId, input);
  }
}
