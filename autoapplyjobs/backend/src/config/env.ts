import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv();

const booleanish = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const csv = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    SUPABASE_URL: z.string().url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

    AUTH_PROVIDER: z.enum(['supabase', 'campuspe-jwt']).default('supabase'),
    CAMPUSPE_JWT_SECRET: z.string().min(1).optional(),
    CAMPUSPE_JWT_ISSUER: z.string().min(1).optional(),
    CAMPUSPE_JWT_AUDIENCE: z.string().min(1).optional(),

    N8N_BASE_URL: z.string().url(),
    N8N_AUTO_APPLY_WEBHOOK_PATH: z
      .string()
      .startsWith('/')
      .default('/webhook/campuspe/student-auto-apply'),
    N8N_AUTO_APPLY_SIGNING_SECRET: z.string().min(16),
    N8N_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(120000),

    CORS_ALLOWED_ORIGINS: csv,

    AUTO_APPLY_MAX_RUNS_PER_HOUR: z.coerce.number().int().min(1).max(1000).default(3),
    AUTO_APPLY_MAX_CONCURRENT_RUNS_PER_STUDENT: z.coerce.number().int().min(1).max(20).default(1),
    AUTO_APPLY_REQUIRE_PROFILE_READINESS: booleanish.default('true'),
  })
  .superRefine((value, ctx) => {
    if (value.AUTH_PROVIDER === 'campuspe-jwt' && !value.CAMPUSPE_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CAMPUSPE_JWT_SECRET'],
        message: 'CAMPUSPE_JWT_SECRET is required when AUTH_PROVIDER=campuspe-jwt',
      });
    }
    if (value.NODE_ENV === 'production' && value.CORS_ALLOWED_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ALLOWED_ORIGINS'],
        message: 'Wildcard CORS origin is not allowed in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Validated process environment. Throws (fail fast) on invalid configuration. */
export function getEnv(): Env {
  if (!cached) {
    cached = parseEnv();
  }
  return cached;
}
