import type { StudentRepository } from '../repositories/student.repository';
import type { AuthenticatedUser } from '../types/auth.types';
import type { StudentRecord } from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

export interface ReadinessResult {
  ready: boolean;
  reason?: 'missing_resume_and_skills' | 'insufficient_profile';
}

export class StudentService {
  constructor(private readonly students: StudentRepository) {}

  /** Resolves the authenticated token subject to a CampusPe student row. */
  async requireStudentForUser(user: AuthenticatedUser): Promise<StudentRecord> {
    const student = await this.students.findByAuthUserId(user.userId);
    if (!student) {
      throw new AppError('STUDENT_NOT_FOUND', {
        internal: { auth_user_id: user.userId },
      });
    }
    return student;
  }

  /** Direct lookup by student_id, for internal (n8n) callers that don't have an auth session. */
  async getByStudentId(studentId: string): Promise<StudentRecord | null> {
    return this.students.findByStudentId(studentId);
  }

  /**
   * Fast guardrail only. n8n remains authoritative for full workflow
   * validation; this just avoids burning a run on an empty profile.
   */
  checkReadiness(student: StudentRecord): ReadinessResult {
    const hasResume = Boolean(student.resume_text && student.resume_text.trim().length > 0);
    if (hasResume) return { ready: true };

    const hasSkills = student.skills.length > 0;
    const hasSupportingProfile =
      Boolean(student.education) || Boolean(student.experience) || student.preferred_roles.length > 0;

    if (hasSkills && hasSupportingProfile) return { ready: true };
    return {
      ready: false,
      reason: hasSkills ? 'insufficient_profile' : 'missing_resume_and_skills',
    };
  }

  assertReady(student: StudentRecord): void {
    const result = this.checkReadiness(student);
    if (!result.ready) {
      throw new AppError('AUTO_APPLY_PROFILE_INCOMPLETE', {
        internal: { student_id: student.student_id, reason: result.reason },
      });
    }
  }
}
