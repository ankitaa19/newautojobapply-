import { TABLES } from '../config/constants';
import type { SupabaseClient } from '../clients/supabase.client';
import type { StudentRecord } from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

export interface StudentRepository {
  findByAuthUserId(authUserId: string): Promise<StudentRecord | null>;
  findByStudentId(studentId: string): Promise<StudentRecord | null>;
  findByEmail(email: string): Promise<StudentRecord | null>;
  findByWhatsappNumber(whatsappNumber: string): Promise<StudentRecord | null>;
  create(input: CreateStudentInput): Promise<StudentRecord>;
  markWhatsappVerified(studentId: string, verifiedAt: string): Promise<StudentRecord>;
}

interface StudentRow {
  student_id: string;
  auth_user_id: string | null;
  full_name: string | null;
  email: string | null;
  whatsapp_number: string | null;
  whatsapp_verified_at: string | null;
  whatsapp_opt_in: boolean | null;
  auto_apply_enabled: boolean | null;
  resume_text: string | null;
  skills: string[] | null;
  education: string | null;
  experience: string | null;
  preferred_roles: string[] | null;
}

export interface CreateStudentInput {
  student_id: string;
  auth_user_id: string;
  full_name: string;
  email: string;
  whatsapp_number: string;
  whatsapp_opt_in: boolean;
  auto_apply_enabled: boolean;
}

const COLUMNS =
  'student_id, auth_user_id, full_name, email, whatsapp_number, whatsapp_verified_at, whatsapp_opt_in, auto_apply_enabled, resume_text, skills, education, experience, preferred_roles';

function toRecord(row: StudentRow): StudentRecord {
  return {
    student_id: row.student_id,
    auth_user_id: row.auth_user_id,
    full_name: row.full_name,
    email: row.email,
    whatsapp_number: row.whatsapp_number,
    whatsapp_verified_at: row.whatsapp_verified_at,
    whatsapp_opt_in: row.whatsapp_opt_in ?? false,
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

  async findByEmail(email: string): Promise<StudentRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.students)
      .select(COLUMNS)
      .ilike('email', email)
      .maybeSingle<StudentRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findByEmail', error } });
    }
    return data ? toRecord(data) : null;
  }

  async findByWhatsappNumber(whatsappNumber: string): Promise<StudentRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.students)
      .select(COLUMNS)
      .eq('whatsapp_number', whatsappNumber)
      .maybeSingle<StudentRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findByWhatsappNumber', error } });
    }
    return data ? toRecord(data) : null;
  }

  async create(input: CreateStudentInput): Promise<StudentRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.students)
      .insert({
        student_id: input.student_id,
        auth_user_id: input.auth_user_id,
        full_name: input.full_name,
        email: input.email,
        whatsapp_number: input.whatsapp_number,
        whatsapp_verified_at: null,
        whatsapp_opt_in: input.whatsapp_opt_in,
        auto_apply_enabled: input.auto_apply_enabled,
      })
      .select(COLUMNS)
      .single<StudentRow>();

    if (error || !data) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'createStudent', error } });
    }
    return toRecord(data);
  }

  async markWhatsappVerified(studentId: string, verifiedAt: string): Promise<StudentRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.students)
      .update({ whatsapp_verified_at: verifiedAt })
      .eq('student_id', studentId)
      .select(COLUMNS)
      .single<StudentRow>();

    if (error || !data) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'markWhatsappVerified', error } });
    }
    return toRecord(data);
  }
}
