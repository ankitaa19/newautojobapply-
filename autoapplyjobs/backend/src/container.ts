import { createAuthProvider } from './auth/providers';
import { HttpN8nClient } from './clients/n8n.client';
import { createSupabaseClient } from './clients/supabase.client';
import type { Env } from './config/env';
import { SupabaseApplicationRepository } from './repositories/application.repository';
import { SupabaseAutoApplyRequestRepository } from './repositories/auto-apply-request.repository';
import { SupabaseAutoApplySettingsRepository } from './repositories/auto-apply-settings.repository';
import { SupabaseStudentRepository } from './repositories/student.repository';
import { ApplicationService } from './services/application.service';
import { AuditService } from './services/audit.service';
import { AutoApplySettingsService } from './services/auto-apply-settings.service';
import { AutoApplyService } from './services/auto-apply.service';
import { N8nService } from './services/n8n.service';
import { StudentService } from './services/student.service';
import type { AuthProvider } from './types/auth.types';
import type { AutoApplyRequestRepository } from './repositories/auto-apply-request.repository';
import { systemClock, type Clock } from './utils/dates';
import type { Logger } from './utils/logger';

/**
 * Everything the HTTP layer needs. Tests build this object with in-memory
 * fakes so no Supabase or n8n instance is required.
 */
export interface AppDependencies {
  logger: Logger;
  clock: Clock;
  authProvider: AuthProvider;
  studentService: StudentService;
  settingsService: AutoApplySettingsService;
  autoApplyService: AutoApplyService;
  applicationService: ApplicationService;
  requests: AutoApplyRequestRepository;
  options: {
    corsAllowedOrigins: string[];
    maxRunsPerHour: number;
  };
}

export function createDependencies(env: Env, logger: Logger, clock: Clock = systemClock): AppDependencies {
  const supabase = createSupabaseClient(env);

  const studentRepository = new SupabaseStudentRepository(supabase);
  const settingsRepository = new SupabaseAutoApplySettingsRepository(supabase);
  const requestRepository = new SupabaseAutoApplyRequestRepository(supabase);
  const applicationRepository = new SupabaseApplicationRepository(supabase);

  const n8nClient = new HttpN8nClient(
    {
      baseUrl: env.N8N_BASE_URL,
      webhookPath: env.N8N_AUTO_APPLY_WEBHOOK_PATH,
      signingSecret: env.N8N_AUTO_APPLY_SIGNING_SECRET,
      timeoutMs: env.N8N_REQUEST_TIMEOUT_MS,
    },
    logger,
  );

  const studentService = new StudentService(studentRepository);
  const settingsService = new AutoApplySettingsService(settingsRepository);
  const n8nService = new N8nService(n8nClient, logger, clock);
  const audit = new AuditService(logger);

  const autoApplyService = new AutoApplyService(
    {
      requests: requestRepository,
      settingsService,
      studentService,
      n8nService,
      audit,
      clock,
    },
    {
      maxConcurrentRunsPerStudent: env.AUTO_APPLY_MAX_CONCURRENT_RUNS_PER_STUDENT,
      requireProfileReadiness: env.AUTO_APPLY_REQUIRE_PROFILE_READINESS,
    },
  );

  return {
    logger,
    clock,
    authProvider: createAuthProvider(env, supabase, clock),
    studentService,
    settingsService,
    autoApplyService,
    applicationService: new ApplicationService(applicationRepository),
    requests: requestRepository,
    options: {
      corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
      maxRunsPerHour: env.AUTO_APPLY_MAX_RUNS_PER_HOUR,
    },
  };
}
