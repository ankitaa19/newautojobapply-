import type { Session } from '@supabase/supabase-js';

import type { SupabaseClient } from '../clients/supabase.client';
import { AppError } from '../utils/errors';

export interface AuthAccountSession {
  access_token: string;
  refresh_token: string;
  expires_in: number | null;
  token_type: string;
  user: {
    id: string;
    email: string | null;
  };
}

export interface CreateAuthAccountResult {
  auth_user_id: string;
  email: string;
  created: true;
}

export interface RevokeSessionsResult {
  revoked: boolean;
  reason: string | null;
}

export interface AuthAccountProvider {
  createEmailPasswordAccount(input: {
    email: string;
    password: string;
    fullName: string;
    whatsappNumber: string;
  }): Promise<CreateAuthAccountResult>;
  deleteNewlyCreatedAccount(authUserId: string): Promise<void>;
  signInWithEmailPassword(email: string, password: string): Promise<AuthAccountSession>;
  updatePassword(authUserId: string, password: string): Promise<void>;
  revokeSessionsForUser(authUserId: string): Promise<RevokeSessionsResult>;
}

export class SupabaseAuthAccountProvider implements AuthAccountProvider {
  constructor(private readonly supabase: SupabaseClient) {}

  async createEmailPasswordAccount(input: {
    email: string;
    password: string;
    fullName: string;
    whatsappNumber: string;
  }): Promise<CreateAuthAccountResult> {
    const { data, error } = await this.supabase.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
        whatsapp_number: input.whatsappNumber,
      },
    });

    if (error || !data.user) {
      throw new AppError('INVALID_REQUEST', {
        message: 'Could not create this account. Please check your details and try again.',
        internal: { provider: 'supabase', op: 'createUser', error },
      });
    }

    return {
      auth_user_id: data.user.id,
      email: data.user.email ?? input.email,
      created: true,
    };
  }

  async deleteNewlyCreatedAccount(authUserId: string): Promise<void> {
    const { error } = await this.supabase.auth.admin.deleteUser(authUserId);
    if (error) {
      throw new AppError('INTERNAL_ERROR', {
        internal: { provider: 'supabase', op: 'deleteUser', auth_user_id: authUserId, error },
      });
    }
  }

  async signInWithEmailPassword(email: string, password: string): Promise<AuthAccountSession> {
    const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      throw new AppError('INVALID_CREDENTIALS', {
        internal: { provider: 'supabase', op: 'signInWithPassword', error },
      });
    }
    return toSession(data.session);
  }

  async updatePassword(authUserId: string, password: string): Promise<void> {
    const { error } = await this.supabase.auth.admin.updateUserById(authUserId, { password });
    if (error) {
      throw new AppError('INTERNAL_ERROR', {
        internal: { provider: 'supabase', op: 'updateUserById', auth_user_id: authUserId, error },
      });
    }
  }

  async revokeSessionsForUser(_authUserId: string): Promise<RevokeSessionsResult> {
    return {
      revoked: false,
      reason: 'supabase_js_admin_signout_requires_user_access_token_not_user_id',
    };
  }
}

function toSession(session: Session): AuthAccountSession {
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in ?? null,
    token_type: session.token_type,
    user: {
      id: session.user.id,
      email: session.user.email ?? null,
    },
  };
}
