import { describe, expect, it } from 'vitest';

import { parseEnv } from '../../src/config/env';

const BASE = {
  NODE_ENV: 'production',
  PORT: '8081',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
  N8N_BASE_URL: 'https://n8n.example.com',
  N8N_AUTO_APPLY_WEBHOOK_PATH: '/webhook/campuspe/student-auto-apply',
  N8N_AUTO_APPLY_SIGNING_SECRET: 'a-sufficiently-long-secret-32-chars',
  N8N_REQUEST_TIMEOUT_MS: '15000',
  CORS_ALLOWED_ORIGINS: 'https://app.campuspe.com,https://www.campuspe.com',
  AUTH_OTP_PEPPER: 'test-otp-pepper-0123456789abcdef',
};

describe('environment validation', () => {
  it('parses a valid configuration', () => {
    const env = parseEnv(BASE);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual([
      'https://app.campuspe.com',
      'https://www.campuspe.com',
    ]);
    expect(env.AUTO_APPLY_MAX_CONCURRENT_RUNS_PER_STUDENT).toBe(1);
    expect(env.AUTO_APPLY_STALE_TIMEOUT_MS).toBe(7_200_000);
  });

  it('fails fast when a production-critical value is missing', () => {
    const { SUPABASE_SERVICE_ROLE_KEY: _omitted, ...withoutKey } = BASE;
    expect(() => parseEnv(withoutKey)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it('rejects a short signing secret', () => {
    expect(() => parseEnv({ ...BASE, N8N_AUTO_APPLY_SIGNING_SECRET: 'short' })).toThrow(
      /N8N_AUTO_APPLY_SIGNING_SECRET/,
    );
  });

  it('rejects wildcard CORS in production', () => {
    expect(() => parseEnv({ ...BASE, CORS_ALLOWED_ORIGINS: '*' })).toThrow(
      /CORS_ALLOWED_ORIGINS/,
    );
  });

  it('requires a JWT secret for the campuspe-jwt provider', () => {
    expect(() => parseEnv({ ...BASE, AUTH_PROVIDER: 'campuspe-jwt' })).toThrow(
      /CAMPUSPE_JWT_SECRET/,
    );
  });
});
