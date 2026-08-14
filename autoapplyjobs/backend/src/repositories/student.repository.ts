import { TABLES } from '../config/constants';
import type { SupabaseClient } from '../clients/supabase.client';
import type { StudentRecord } from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

export interface StudentRepository {
  findByAuthUserId(authUserId: string): Promise<StudentRecord | null>;
  findByStudentId(studentId: string): Promise<StudentRecord | null>;
}

interface StudentRow {
  student_id: string;
  auth_user_id: string | null;
  full_name: string | null;
  email: string | null;
  auto_apply_enabled: boolean | null;
  resume_text: string | null;
  skills: string[] | null;
  education: string | null;
  experience: string | null;
  preferred_roles: string[] | null;
}

const COLUMNS =
  'student_id, auth_user_id, full_name, email, auto_apply_enabled, resume_text, skills, education, experience, preferred_roles';

function toRecord(row: StudentRow): StudentRecord {
  return {
    student_id: row.student_id,
    auth_user_id: row.auth_user_id,
    full_name: row.full_name,
    email: row.email,
    auto_apply_enabled: row.auto_apply_enabled ?? false,
    resume_text: row.resume_text,
    skills: row.skills ?? [],
    education: row.education,
    experience: row.experience,
    preferred_roles: row.preferred_roles ?? [],
  };
}

export class SupabaseStudentRepository implements StudentRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findByAuthUserId(authUserId: string): Promise<StudentRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.students)
      .select(COLUMNS)
      .eq('auth_user_id', authUserId)
      .maybeSingle<StudentRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findByAuthUserId', error } });
    }
    return data ? toRecord(data) : null;
  }

  async findByStudentId(studentId: string): Promise<StudentRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.students)
      .select(COLUMNS)
      .eq('student_id', studentId)
      .maybeSingle<StudentRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findByStudentId', error } });
    }
    return data ? toRecord(data) : null;
  }
}
