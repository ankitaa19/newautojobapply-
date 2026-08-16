import { createAuthProvider } from './auth/providers';
import { SupabaseAuthAccountProvider, type AuthAccountProvider } from './auth/accounts';
import { HttpN8nClient } from './clients/n8n.client';
import { createSupabaseClient } from './clients/supabase.client';
import { DisabledWhatsAppClient, WabbWhatsAppClient } from './clients/wabb.client';
import type { Env } from './config/env';
import { SupabaseAuthChallengeRepository } from './repositories/auth-challenge.repository';
import { SupabaseApplicationNotificationRepository } from './repositories/application-notification.repository';
import { SupabaseApplicationRepository } from './repositories/application.repository';
import { SupabaseAutoApplyRequestRepository } from './repositories/auto-apply-request.repository';
import { SupabaseAutoApplySettingsRepository } from './repositories/auto-apply-settings.repository';
import { SupabaseJobRepository } from './repositories/job.repository';
import { SupabaseStudentRepository } from './repositories/student.repository';
import { ApplicationService } from './services/application.service';
import { ApplicationNotificationService } from './services/application-notification.service';
import { AuditService } from './services/audit.service';
import { AuthService } from './services/auth.service';
import { AutoApplySettingsService } from './services/auto-apply-settings.service';
import { AutoApplyService } from './services/auto-apply.service';
import { BrowserAutoSubmitService } from './services/browser-auto-submit.service';
import { CampuspeDirectApplyService } from './services/campuspe-direct-apply.service';
import { JobService } from './services/job.service';
import { N8nService } from './services/n8n.service';
import { PlaywrightBrowserExecutor } from './services/playwright-browser-executor';
import { StudentService } from './services/student.service';
import { SupportedAtsApplyService } from './services/supported-ats-apply.service';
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
  authService: AuthService;
  studentService: StudentService;
  settingsService: AutoApplySettingsService;
  autoApplyService: AutoApplyService;
  applicationService: ApplicationService;
  applicationNotificationService: ApplicationNotificationService;
  jobService: JobService;
  campuspeDirectApplyService: CampuspeDirectApplyService;
  supportedAtsApplyService: SupportedAtsApplyService;
  browserAutoSubmitService: BrowserAutoSubmitService;
  requests: AutoApplyRequestRepository;
  options: {
    corsAllowedOrigins: string[];
    n8nSigningSecret: string;
  };
}

export function createDependencies(env: Env, logger: Logger, clock: Clock = systemClock): AppDependencies {
  const supabase = createSupabaseClient(env);

  const studentRepository = new SupabaseStudentRepository(supabase);
  const authChallengeRepository = new SupabaseAuthChallengeRepository(supabase);
  const settingsRepository = new SupabaseAutoApplySettingsRepository(supabase);
  const requestRepository = new SupabaseAutoApplyRequestRepository(supabase);
  const applicationRepository = new SupabaseApplicationRepository(supabase);
  const applicationNotificationRepository = new SupabaseApplicationNotificationRepository(supabase);
  const jobRepository = new SupabaseJobRepository(supabase);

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
  const authAccounts: AuthAccountProvider = new SupabaseAuthAccountProvider(supabase);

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
      staleTimeoutMs: env.AUTO_APPLY_STALE_TIMEOUT_MS,
    },
  );

  const applicationService = new ApplicationService(applicationRepository);
  const jobService = new JobService(jobRepository, clock);
  const whatsAppClient =
    env.WABB_API_KEY
      ? new WabbWhatsAppClient({
          baseUrl: env.WABB_BASE_URL,
          apiKey: env.WABB_API_KEY,
          timeoutMs: env.WABB_TIMEOUT_MS,
        })
      : new DisabledWhatsAppClient();

  return {
    logger,
    clock,
    authProvider: createAuthProvider(env, supabase, clock),
    authService: new AuthService(
      {
        students: studentRepository,
        challenges: authChallengeRepository,
        authAccounts,
        whatsAppClient,
        clock,
        logger,
      },
      {
        otpPepper: env.AUTH_OTP_PEPPER,
        otpTtlSeconds: env.AUTH_OTP_TTL_SECONDS,
        otpMaxAttempts: env.AUTH_OTP_MAX_ATTEMPTS,
        resendCooldownSeconds: env.AUTH_OTP_RESEND_COOLDOWN_SECONDS,
        resetTokenTtlSeconds: env.AUTH_RESET_TOKEN_TTL_SECONDS,
        numberRateLimitPerHour: env.AUTH_OTP_NUMBER_RATE_LIMIT_PER_HOUR,
        ipRateLimitPerHour: env.AUTH_OTP_IP_RATE_LIMIT_PER_HOUR,
      },
    ),
    studentService,
    settingsService,
    autoApplyService,
    applicationService,
    applicationNotificationService: new ApplicationNotificationService({
      applicationService,
      studentService,
      notifications: applicationNotificationRepository,
      whatsAppClient,
      clock,
      enabled: env.WHATSAPP_NOTIFICATIONS_ENABLED,
    }),
    jobService,
    campuspeDirectApplyService: new CampuspeDirectApplyService({
      studentService,
      jobService,
      applicationService,
      clock,
    }),
    supportedAtsApplyService: new SupportedAtsApplyService({
      studentService,
      jobService,
      applicationService,
      clock,
    }),
    browserAutoSubmitService: new BrowserAutoSubmitService(
      {
        studentService,
        jobService,
        applicationService,
        requests: requestRepository,
        clock,
        allowLocalhostApplicationUrls: env.BROWSER_AUTO_SUBMIT_ALLOW_LOCALHOST,
      },
      new PlaywrightBrowserExecutor({
        enabled: env.BROWSER_AUTO_SUBMIT_ENABLED,
        dryRun: env.BROWSER_AUTO_SUBMIT_DRY_RUN,
        executablePath: env.BROWSER_AUTO_SUBMIT_CHROME_EXECUTABLE_PATH,
        timeoutMs: env.BROWSER_AUTO_SUBMIT_TIMEOUT_MS,
        logger,
      }),
    ),
    requests: requestRepository,
    options: {
      corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
      n8nSigningSecret: env.N8N_AUTO_APPLY_SIGNING_SECRET,
    },
  };
}
