import type { SupabaseClient } from '../clients/supabase.client';
import { TABLES } from '../config/constants';
import type {
  AuthChallengePurpose,
  AuthChallengeRecord,
  CreateAuthChallengeInput,
} from '../types/auth-challenge.types';
import { AppError } from '../utils/errors';

export interface AuthChallengeRepository {
  create(input: CreateAuthChallengeInput): Promise<AuthChallengeRecord>;
  findById(id: string): Promise<AuthChallengeRecord | null>;
  findActiveByWhatsappNumber(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
  ): Promise<AuthChallengeRecord | null>;
  findByResetTokenHash(resetTokenHash: string): Promise<AuthChallengeRecord | null>;
  supersedeActive(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    supersededAt: string,
  ): Promise<void>;
  incrementAttempts(id: string, attemptCount: number, updatedAt: string): Promise<void>;
  markVerified(id: string, verifiedAt: string, updatedAt: string): Promise<void>;
  attachResetToken(
    id: string,
    resetTokenHash: string,
    resetTokenExpiresAt: string,
    updatedAt: string,
  ): Promise<void>;
  markUsed(id: string, usedAt: string, updatedAt: string): Promise<void>;
  markResetTokenUsed(id: string, usedAt: string, updatedAt: string): Promise<void>;
  countRecentForWhatsappNumber(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    sinceIso: string,
  ): Promise<number>;
  countRecentForIp(ipHash: string, purpose: AuthChallengePurpose, sinceIso: string): Promise<number>;
}

const COLUMNS =
  'id, student_id, auth_user_id, whatsapp_number, purpose, otp_hash, expires_at, attempt_count, max_attempts, resend_available_at, verified_at, used_at, superseded_at, reset_token_hash, reset_token_expires_at, reset_token_used_at, request_ip_hash, user_agent_hash, created_at, updated_at';

type AuthChallengeRow = AuthChallengeRecord;

export class SupabaseAuthChallengeRepository implements AuthChallengeRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async create(input: CreateAuthChallengeInput): Promise<AuthChallengeRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.authChallenges)
      .insert({
        ...input,
        attempt_count: 0,
        verified_at: null,
        used_at: null,
        superseded_at: null,
        reset_token_hash: null,
        reset_token_expires_at: null,
        reset_token_used_at: null,
      })
      .select(COLUMNS)
      .single<AuthChallengeRow>();

    if (error || !data) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'createAuthChallenge', error } });
    }
    return data;
  }

  async findById(id: string): Promise<AuthChallengeRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.authChallenges)
      .select(COLUMNS)
      .eq('id', id)
      .maybeSingle<AuthChallengeRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findAuthChallengeById', error } });
    }
    return data ?? null;
  }

  async findActiveByWhatsappNumber(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
  ): Promise<AuthChallengeRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.authChallenges)
      .select(COLUMNS)
      .eq('whatsapp_number', whatsappNumber)
      .eq('purpose', purpose)
      .is('verified_at', null)
      .is('used_at', null)
      .is('superseded_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<AuthChallengeRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findActiveAuthChallenge', error } });
    }
    return data ?? null;
  }

  async findByResetTokenHash(resetTokenHash: string): Promise<AuthChallengeRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.authChallenges)
      .select(COLUMNS)
      .eq('reset_token_hash', resetTokenHash)
      .is('reset_token_used_at', null)
      .maybeSingle<AuthChallengeRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findResetToken', error } });
    }
    return data ?? null;
  }

  async supersedeActive(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    supersededAt: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from(TABLES.authChallenges)
      .update({ superseded_at: supersededAt, updated_at: supersededAt })
      .eq('whatsapp_number', whatsappNumber)
      .eq('purpose', purpose)
      .is('verified_at', null)
      .is('used_at', null)
      .is('superseded_at', null);

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'supersedeAuthChallenges', error } });
    }
  }

  async incrementAttempts(id: string, attemptCount: number, updatedAt: string): Promise<void> {
    await this.update(id, { attempt_count: attemptCount, updated_at: updatedAt }, 'incrementAttempts');
  }

  async markVerified(id: string, verifiedAt: string, updatedAt: string): Promise<void> {
    await this.update(id, { verified_at: verifiedAt, used_at: verifiedAt, updated_at: updatedAt }, 'markVerified');
  }

  async attachResetToken(
    id: string,
    resetTokenHash: string,
    resetTokenExpiresAt: string,
    updatedAt: string,
  ): Promise<void> {
    await this.update(
      id,
      {
        reset_token_hash: resetTokenHash,
        reset_token_expires_at: resetTokenExpiresAt,
        updated_at: updatedAt,
      },
      'attachResetToken',
    );
  }

  async markUsed(id: string, usedAt: string, updatedAt: string): Promise<void> {
    await this.update(id, { used_at: usedAt, updated_at: updatedAt }, 'markUsed');
  }

  async markResetTokenUsed(id: string, usedAt: string, updatedAt: string): Promise<void> {
    await this.update(
      id,
      { reset_token_used_at: usedAt, used_at: usedAt, updated_at: updatedAt },
      'markResetTokenUsed',
    );
  }

  async countRecentForWhatsappNumber(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    sinceIso: string,
  ): Promise<number> {
    const { count, error } = await this.supabase
      .from(TABLES.authChallenges)
      .select('id', { count: 'exact', head: true })
      .eq('whatsapp_number', whatsappNumber)
      .eq('purpose', purpose)
      .gte('created_at', sinceIso);

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'countChallengesByNumber', error } });
    }
    return count ?? 0;
  }

  async countRecentForIp(
    ipHash: string,
    purpose: AuthChallengePurpose,
    sinceIso: string,
  ): Promise<number> {
    const { count, error } = await this.supabase
      .from(TABLES.authChallenges)
      .select('id', { count: 'exact', head: true })
      .eq('request_ip_hash', ipHash)
      .eq('purpose', purpose)
      .gte('created_at', sinceIso);

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'countChallengesByIp', error } });
    }
    return count ?? 0;
  }

  private async update(
    id: string,
    values: Record<string, unknown>,
    op: string,
  ): Promise<void> {
    const { error } = await this.supabase.from(TABLES.authChallenges).update(values).eq('id', id);
    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op, error } });
    }
  }
}
