import { describe, expect, it } from 'vitest';

import { StudentService } from '../../src/services/student.service';
import { AppError } from '../../src/utils/errors';
import { InMemoryStudentRepository, makeStudent } from '../helpers/fakes';

const service = new StudentService(new InMemoryStudentRepository([makeStudent()]));

describe('StudentService.requireStudentForUser', () => {
  it('resolves the student that owns the authenticated user id', async () => {
    const student = await service.requireStudentForUser({ userId: 'auth-user-1' });
    expect(student.student_id).toBe('student-1');
  });

  it('throws STUDENT_NOT_FOUND for an unknown auth user', async () => {
    await expect(service.requireStudentForUser({ userId: 'nobody' })).rejects.toMatchObject({
      code: 'STUDENT_NOT_FOUND',
    });
  });
});

describe('StudentService.checkReadiness', () => {
  it('accepts a student with resume text', () => {
    expect(service.checkReadiness(makeStudent()).ready).toBe(true);
  });

  it('accepts skills plus one supporting profile signal', () => {
    const student = makeStudent({
      resume_text: null,
      skills: ['sql'],
      education: null,
      experience: null,
      preferred_roles: ['Data Analyst'],
    });
    expect(service.checkReadiness(student).ready).toBe(true);
  });

  it('rejects an empty profile', () => {
    const student = makeStudent({
      resume_text: '   ',
      skills: [],
      education: null,
      experience: null,
      preferred_roles: [],
    });
    expect(service.checkReadiness(student)).toEqual({
      ready: false,
      reason: 'missing_resume_and_skills',
    });
    expect(() => service.assertReady(student)).toThrow(AppError);
  });

  it('rejects skills without any supporting profile data', () => {
    const student = makeStudent({
      resume_text: null,
      skills: ['sql'],
      education: null,
      experience: null,
      preferred_roles: [],
    });
    expect(service.checkReadiness(student).reason).toBe('insufficient_profile');
  });
});
