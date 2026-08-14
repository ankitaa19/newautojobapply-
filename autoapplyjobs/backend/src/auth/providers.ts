import type { SupabaseClient } from '../clients/supabase.client';
import type { Env } from '../config/env';
import { verifyHs256Jwt } from '../security/jwt';
import type { AuthProvider, AuthenticatedUser } from '../types/auth.types';
import { unixSeconds } from '../utils/dates';
import type { Clock } from '../utils/dates';
import { AppError } from '../utils/errors';

/** Verifies Supabase Auth access tokens against the Supabase Auth API. */
export class SupabaseAuthProvider implements AuthProvider {
  readonly name = 'supabase';

  constructor(private readonly supabase: SupabaseClient) {}

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    const { data, error } = await this.supabase.auth.getUser(token);
    if (error || !data.user) {
      throw new AppError('AUTH_REQUIRED', { internal: { provider: 'supabase', error } });
    }
    return {
      userId: data.user.id,
      ...(data.user.email ? { email: data.user.email } : {}),
    };
  }
}

/** Verifies HS256 session tokens issued by the existing CampusPe backend. */
export class CampusPeJwtAuthProvider implements AuthProvider {
  readonly name = 'campuspe-jwt';

  constructor(
    private readonly config: { secret: string; issuer?: string; audience?: string },
    private readonly clock: Clock,
  ) {}

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    try {
      const claims = verifyHs256Jwt(token, {
        secret: this.config.secret,
        ...(this.config.issuer ? { issuer: this.config.issuer } : {}),
        ...(this.config.audience ? { audience: this.config.audience } : {}),
        nowSeconds: unixSeconds(this.clock.now()),
      });
      const email = typeof claims.email === 'string' ? claims.email : undefined;
      return {
        userId: claims.sub as string,
        ...(email ? { email } : {}),
      };
    } catch (cause) {
      throw new AppError('AUTH_REQUIRED', { internal: { provider: 'campuspe-jwt' }, cause });
    }
  }
}

export function createAuthProvider(
  env: Env,
  supabase: SupabaseClient,
  clock: Clock,
): AuthProvider {
  if (env.AUTH_PROVIDER === 'campuspe-jwt') {
    return new CampusPeJwtAuthProvider(
      {
        secret: env.CAMPUSPE_JWT_SECRET as string,
        ...(env.CAMPUSPE_JWT_ISSUER ? { issuer: env.CAMPUSPE_JWT_ISSUER } : {}),
        ...(env.CAMPUSPE_JWT_AUDIENCE ? { audience: env.CAMPUSPE_JWT_AUDIENCE } : {}),
      },
      clock,
    );
  }
  return new SupabaseAuthProvider(supabase);
}
