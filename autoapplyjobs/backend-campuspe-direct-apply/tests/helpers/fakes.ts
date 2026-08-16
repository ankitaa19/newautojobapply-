import { buildApp } from '../../src/app';
import type {
  AuthAccountProvider,
  AuthAccountSession,
  CreateAuthAccountResult,
  RevokeSessionsResult,
} from '../../src/auth/accounts';
import type { WhatsAppClient, WhatsAppSendResult } from '../../src/clients/wabb.client';
import type { AppDependencies } from '../../src/container';
import { ACTIVE_AUTO_APPLY_STATUSES, ACTIVE_APPLICATION_STATUSES } from '../../src/config/constants';
import type { AutoApplyRequestStatus } from '../../src/config/constants';
import type { ApplicationNotificationRepository } from '../../src/repositories/application-notification.repository';
import type { ApplicationRepository } from '../../src/repositories/application.repository';
import type { AutoApplyRequestRepository } from '../../src/repositories/auto-apply-request.repository';
import type { AutoApplySettingsRepository } from '../../src/repositories/auto-apply-settings.repository';
import type { AuthChallengeRepository } from '../../src/repositories/auth-challenge.repository';
import type { JobRepository } from '../../src/repositories/job.repository';
import type { CreateStudentInput, StudentRepository } from '../../src/repositories/student.repository';
import { ApplicationNotificationService } from '../../src/services/application-notification.service';
import { ApplicationService } from '../../src/services/application.service';
import { AuditService } from '../../src/services/audit.service';
import { AuthService } from '../../src/services/auth.service';
import { AutoApplySettingsService } from '../../src/services/auto-apply-settings.service';
import { AutoApplyService } from '../../src/services/auto-apply.service';
import {
  BrowserAutoSubmitService,
  type BrowserExecutor,
} from '../../src/services/browser-auto-submit.service';
import { CampuspeDirectApplyService } from '../../src/services/campuspe-direct-apply.service';
import { JobService } from '../../src/services/job.service';
import { N8nService } from '../../src/services/n8n.service';
import { StudentService } from '../../src/services/student.service';
import {
  SupportedAtsApplyService,
  type SupportedAtsAdapter,
} from '../../src/services/supported-ats-apply.service';
import type {
  ApplicationListFilters,
  ApplicationRecord,
  DirectApplySubmissionInput,
  Paginated,
} from '../../src/types/application.types';
import type { AuthProvider, AuthenticatedUser } from '../../src/types/auth.types';
import type {
  AutoApplyRequestRecord,
  AutoApplySettings,
  CompleteAutoApplyRequestInput,
  CreateAutoApplyRequestInput,
  CreateAutoApplyRequestResult,
  StudentRecord,
} from '../../src/types/auto-apply.types';
import type { N8nCallResult, N8nClient, N8nRequestMeta } from '../../src/types/n8n.types';
import type { JobDetail, JobListFilters, JobListItem, PaginatedJobs } from '../../src/types/job.types';
import type {
  ApplicationNotificationRecord,
  CreateNotificationInput,
  NotificationStatus,
} from '../../src/types/notification.types';
import type {
  AuthChallengePurpose,
  AuthChallengeRecord,
  CreateAuthChallengeInput,
} from '../../src/types/auth-challenge.types';
import type { Clock } from '../../src/utils/dates';
import { AppError } from '../../src/utils/errors';
import { createLogger } from '../../src/utils/logger';

export const FIXED_NOW = new Date('2026-01-01T10:00:00.000Z');

export const fixedClock: Clock = { now: () => FIXED_NOW };

export function makeStudent(overrides: Partial<StudentRecord> = {}): StudentRecord {
  return {
    student_id: 'student-1',
    auth_user_id: 'auth-user-1',
    full_name: 'Asha Rao',
    email: 'asha@example.com',
    whatsapp_number: '919999999999',
    whatsapp_verified_at: FIXED_NOW.toISOString(),
    whatsapp_opt_in: true,
    auto_apply_enabled: true,
    resume_text: 'Experienced frontend engineer.',
    skills: ['react', 'typescript'],
    education: 'B.Tech',
    experience: '2 years',
    preferred_roles: ['Frontend Engineer'],
    ...overrides,
  };
}

export function makeSettings(overrides: Partial<AutoApplySettings> = {}): AutoApplySettings {
  return {
    enabled: true,
    match_threshold: 75,
    max_applications: 20,
    preferred_locations: ['Bengaluru'],
    employment_types: ['full_time'],
    remote_preference: 'any',
    minimum_salary: null,
    ...overrides,
  };
}

export function makeJob(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    id: 1,
    job_id: 'job-1',
    dedupe_key: 'job-key-1',
    company_name: 'Stripe',
    title: 'Frontend Engineer',
    description: 'Build frontend systems with React and TypeScript.',
    responsibilities: 'Build UI and collaborate with product teams.',
    requirements: 'React, TypeScript, and testing experience.',
    skills: ['react', 'typescript'],
    role_category: 'frontend',
    department: 'engineering',
    team: 'payments',
    category: 'software',
    location: 'Bengaluru, Karnataka, India',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    remote_status: 'remote',
    employment_type: 'full_time',
    salary: null,
    salary_min: null,
    salary_max: null,
    currency: 'INR',
    salary_period: 'year',
    experience_min: null,
    experience_max: null,
    education: ['B.Tech'],
    graduation_years: [2025, 2026],
    eligible_courses: ['Computer Science'],
    eligible_branches: ['CSE'],
    minimum_cgpa: null,
    apply_supported: true,
    campuspe_direct: false,
    requires_login: null,
    requires_mfa: null,
    has_captcha: null,
    has_assessment: null,
    screening_questions: null,
    blocker_check_status: 'unknown',
    job_url: 'https://jobs.example.com/stripe/frontend',
    source_name: 'Stripe Careers',
    source_platform: 'Greenhouse',
    source_job_id: 'stripe-frontend',
    posted_at: '2026-01-01T09:00:00.000Z',
    expires_at: '2026-02-01T09:00:00.000Z',
    first_seen_at: '2026-01-01T09:00:00.000Z',
    last_seen_at: '2026-01-01T09:00:00.000Z',
    normalization_version: 'v1',
    enrichment_status: 'complete',
    enrichment_sources: ['n8n'],
    unknown_fields: [],
    quality_score: 91,
    is_active: true,
    ...overrides,
  };
}

export class InMemoryStudentRepository implements StudentRepository {
  constructor(
    private readonly students: StudentRecord[],
    private readonly fail: 'create' | undefined = undefined,
  ) {}

  async findByAuthUserId(authUserId: string): Promise<StudentRecord | null> {
    return this.students.find((student) => student.auth_user_id === authUserId) ?? null;
  }

  async findByStudentId(studentId: string): Promise<StudentRecord | null> {
    return this.students.find((student) => student.student_id === studentId) ?? null;
  }

  async findByEmail(email: string): Promise<StudentRecord | null> {
    return this.students.find((student) => student.email?.toLowerCase() === email.toLowerCase()) ?? null;
  }

  async findByWhatsappNumber(whatsappNumber: string): Promise<StudentRecord | null> {
    return this.students.find((student) => student.whatsapp_number === whatsappNumber) ?? null;
  }

  async create(input: CreateStudentInput): Promise<StudentRecord> {
    if (this.fail === 'create') throw new AppError('DATABASE_ERROR');
    const student: StudentRecord = {
      student_id: input.student_id,
      auth_user_id: input.auth_user_id,
      full_name: input.full_name,
      email: input.email,
      whatsapp_number: input.whatsapp_number,
      whatsapp_verified_at: null,
      whatsapp_opt_in: input.whatsapp_opt_in,
      auto_apply_enabled: input.auto_apply_enabled,
      resume_text: null,
      skills: [],
      education: null,
      experience: null,
      preferred_roles: [],
    };
    this.students.push(student);
    return student;
  }

  async markWhatsappVerified(studentId: string, verifiedAt: string): Promise<StudentRecord> {
    const student = await this.findByStudentId(studentId);
    if (!student) throw new AppError('STUDENT_NOT_FOUND');
    student.whatsapp_verified_at = verifiedAt;
    return student;
  }
}

export class InMemorySettingsRepository implements AutoApplySettingsRepository {
  constructor(private readonly settings = new Map<string, AutoApplySettings>()) {}

  async findByStudentId(studentId: string): Promise<AutoApplySettings | null> {
    return this.settings.get(studentId) ?? null;
  }

  async upsert(studentId: string, settings: AutoApplySettings): Promise<AutoApplySettings> {
    this.settings.set(studentId, settings);
    return settings;
  }
}

export class InMemoryRequestRepository implements AutoApplyRequestRepository {
  readonly rows: AutoApplyRequestRecord[] = [];

  async create(input: CreateAutoApplyRequestInput): Promise<AutoApplyRequestRecord> {
    const record: AutoApplyRequestRecord = {
      ...input,
      summary: null,
      error_code: null,
      finished_at: null,
    };
    this.rows.push(record);
    return record;
  }

  async createOrGetByIdempotencyKey(
    input: CreateAutoApplyRequestInput,
  ): Promise<CreateAutoApplyRequestResult> {
    const existing = await this.findByIdempotencyKey(input.student_id, input.idempotency_key);
    if (existing) return { record: existing, created: false };

    const active = await this.findActiveByStudentId(input.student_id);
    if (active.length > 0) {
      throw new AppError('RUN_ALREADY_ACTIVE');
    }

    return { record: await this.create(input), created: true };
  }

  async findByRequestId(requestId: string): Promise<AutoApplyRequestRecord | null> {
    return this.rows.find((row) => row.request_id === requestId) ?? null;
  }

  async findByIdempotencyKey(
    studentId: string,
    idempotencyKey: string,
  ): Promise<AutoApplyRequestRecord | null> {
    return (
      this.rows.find(
        (row) => row.student_id === studentId && row.idempotency_key === idempotencyKey,
      ) ?? null
    );
  }

  async findActiveByStudentId(studentId: string): Promise<AutoApplyRequestRecord[]> {
    return this.rows.filter(
      (row) => row.student_id === studentId && ACTIVE_AUTO_APPLY_STATUSES.includes(row.status),
    );
  }

  async complete(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord> {
    const record = this.rows.find((row) => row.request_id === requestId);
    if (!record) throw new Error(`unknown request ${requestId}`);
    record.status = input.status;
    record.summary = input.summary ?? null;
    record.error_code = input.error_code ?? null;
    record.finished_at = input.finished_at;
    return record;
  }

  async completeActive(
    requestId: string,
    input: CompleteAutoApplyRequestInput,
  ): Promise<AutoApplyRequestRecord | null> {
    const record = this.rows.find(
      (row) => row.request_id === requestId && ACTIVE_AUTO_APPLY_STATUSES.includes(row.status),
    );
    if (!record) return null;
    record.status = input.status;
    record.summary = input.summary ?? null;
    record.error_code = input.error_code ?? null;
    record.finished_at = input.finished_at;
    return record;
  }

  async cancelActiveForStudent(
    requestId: string,
    studentId: string,
    finishedAt: string,
  ): Promise<AutoApplyRequestRecord | null> {
    const record = this.rows.find(
      (row) =>
        row.request_id === requestId &&
        row.student_id === studentId &&
        ACTIVE_AUTO_APPLY_STATUSES.includes(row.status),
    );
    if (!record) return null;
    record.status = 'cancelled';
    record.error_code = null;
    record.finished_at = finishedAt;
    return record;
  }

  async markRunningIfQueued(
    requestId: string,
    studentId: string,
  ): Promise<AutoApplyRequestRecord | null> {
    const record = this.rows.find(
      (row) => row.request_id === requestId && row.student_id === studentId && row.status === 'queued',
    );
    if (!record) return null;
    record.status = 'running';
    return record;
  }

  async updateStatus(requestId: string, status: AutoApplyRequestStatus): Promise<void> {
    const record = this.rows.find((row) => row.request_id === requestId);
    if (record) record.status = status;
  }
}

export class InMemoryApplicationRepository implements ApplicationRepository {
  constructor(
    private readonly applications: ApplicationRecord[] = [],
    private readonly fail: 'upsert' | undefined = undefined,
  ) {}

  async listForStudent(
    studentId: string,
    filters: ApplicationListFilters,
  ): Promise<Paginated<ApplicationRecord>> {
    const owned = this.applications.filter((application) => {
      if (application.student_id !== studentId) return false;
      if (filters.status && application.status !== filters.status) return false;
      if (filters.source_platform && application.source_platform !== filters.source_platform) {
        return false;
      }
      if (
        filters.company &&
        !(application.company_name ?? '').toLowerCase().includes(filters.company.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
    const from = (filters.page - 1) * filters.limit;
    return {
      items: owned.slice(from, from + filters.limit),
      page: filters.page,
      limit: filters.limit,
      total: owned.length,
    };
  }

  async findByIdForStudent(
    studentId: string,
    applicationId: string,
  ): Promise<ApplicationRecord | null> {
    return (
      this.applications.find(
        (application) =>
          application.application_key === applicationId && application.student_id === studentId,
      ) ?? null
    );
  }

  async findByApplicationKey(applicationKey: string): Promise<ApplicationRecord | null> {
    return (
      this.applications.find((application) => application.application_key === applicationKey) ??
      null
    );
  }

  async findActiveForStudentAndJob(
    studentId: string,
    jobDedupeKey: string,
  ): Promise<ApplicationRecord | null> {
    return (
      this.applications.find(
        (application) =>
          application.student_id === studentId &&
          application.job_dedupe_key === jobDedupeKey &&
          ACTIVE_APPLICATION_STATUSES.includes(application.status),
      ) ?? null
    );
  }

  async upsertSubmission(input: DirectApplySubmissionInput): Promise<ApplicationRecord> {
    if (this.fail === 'upsert') {
      throw new AppError('PERSISTENCE_FAILURE', { internal: { op: 'upsertApplicationSubmission' } });
    }
    const nowIso = new Date().toISOString();
    const existingIndex = this.applications.findIndex(
      (application) => application.application_key === input.application_key,
    );
    const record: ApplicationRecord = {
      application_key: input.application_key,
      student_id: input.student_id,
      request_id: input.request_id,
      job_dedupe_key: input.job_dedupe_key,
      company_name: input.company_name,
      title: input.title,
      job_url: input.job_url,
      match_score: input.match_score,
      status: input.status,
      submitted: input.submitted,
      application_method: input.application_method,
      source_platform: input.source_platform,
      external_application_id: input.external_application_id,
      failure_reason: input.failure_reason,
      created_at: existingIndex >= 0 ? this.applications[existingIndex]!.created_at : nowIso,
      updated_at: nowIso,
      submitted_at: input.submitted_at,
    };
    if (existingIndex >= 0) {
      this.applications[existingIndex] = record;
    } else {
      this.applications.push(record);
    }
    return record;
  }
}

export class InMemoryApplicationNotificationRepository
  implements ApplicationNotificationRepository
{
  readonly rows: ApplicationNotificationRecord[] = [];

  async findByKey(notificationKey: string): Promise<ApplicationNotificationRecord | null> {
    return this.rows.find((row) => row.notification_key === notificationKey) ?? null;
  }

  async createPending(input: CreateNotificationInput): Promise<ApplicationNotificationRecord> {
    const existing = await this.findByKey(input.notification_key);
    if (existing) return existing;
    const nowIso = new Date().toISOString();
    const record: ApplicationNotificationRecord = {
      ...input,
      status: 'pending',
      provider_message_id: null,
      failure_reason: null,
      created_at: nowIso,
      updated_at: nowIso,
      sent_at: null,
    };
    this.rows.push(record);
    return record;
  }

  async markComplete(
    notificationKey: string,
    input: {
      status: NotificationStatus;
      provider_message_id?: string | null;
      failure_reason?: string | null;
      sent_at?: string | null;
    },
  ): Promise<ApplicationNotificationRecord> {
    const record = await this.findByKey(notificationKey);
    if (!record) throw new Error(`unknown notification ${notificationKey}`);
    record.status = input.status;
    record.provider_message_id = input.provider_message_id ?? null;
    record.failure_reason = input.failure_reason ?? null;
    record.sent_at = input.sent_at ?? null;
    record.updated_at = new Date().toISOString();
    return record;
  }
}

export class FakeWhatsAppClient implements WhatsAppClient {
  readonly sends: Array<{ recipientPhone: string; message: string }> = [];

  constructor(private readonly result: WhatsAppSendResult | Error = { provider_message_id: 'msg-1' }) {}

  async sendText(input: { recipientPhone: string; message: string }): Promise<WhatsAppSendResult> {
    this.sends.push(input);
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

export class InMemoryAuthChallengeRepository implements AuthChallengeRepository {
  readonly rows: AuthChallengeRecord[] = [];

  async create(input: CreateAuthChallengeInput): Promise<AuthChallengeRecord> {
    const nowIso = FIXED_NOW.toISOString();
    const row: AuthChallengeRecord = {
      ...input,
      attempt_count: 0,
      verified_at: null,
      used_at: null,
      superseded_at: null,
      reset_token_hash: null,
      reset_token_expires_at: null,
      reset_token_used_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.rows.push(row);
    return row;
  }

  async findById(id: string): Promise<AuthChallengeRecord | null> {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async findActiveByWhatsappNumber(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
  ): Promise<AuthChallengeRecord | null> {
    return (
      this.rows.find(
        (row) =>
          row.whatsapp_number === whatsappNumber &&
          row.purpose === purpose &&
          !row.verified_at &&
          !row.used_at &&
          !row.superseded_at,
      ) ?? null
    );
  }

  async findByResetTokenHash(resetTokenHash: string): Promise<AuthChallengeRecord | null> {
    return (
      this.rows.find(
        (row) => row.reset_token_hash === resetTokenHash && !row.reset_token_used_at,
      ) ?? null
    );
  }

  async supersedeActive(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    supersededAt: string,
  ): Promise<void> {
    for (const row of this.rows) {
      if (
        row.whatsapp_number === whatsappNumber &&
        row.purpose === purpose &&
        !row.verified_at &&
        !row.used_at &&
        !row.superseded_at
      ) {
        row.superseded_at = supersededAt;
        row.updated_at = supersededAt;
      }
    }
  }

  async incrementAttempts(id: string, attemptCount: number, updatedAt: string): Promise<void> {
    const row = await this.findById(id);
    if (row) {
      row.attempt_count = attemptCount;
      row.updated_at = updatedAt;
    }
  }

  async markVerified(id: string, verifiedAt: string, updatedAt: string): Promise<void> {
    const row = await this.findById(id);
    if (row) {
      row.verified_at = verifiedAt;
      row.used_at = verifiedAt;
      row.updated_at = updatedAt;
    }
  }

  async attachResetToken(
    id: string,
    resetTokenHash: string,
    resetTokenExpiresAt: string,
    updatedAt: string,
  ): Promise<void> {
    const row = await this.findById(id);
    if (row) {
      row.reset_token_hash = resetTokenHash;
      row.reset_token_expires_at = resetTokenExpiresAt;
      row.updated_at = updatedAt;
    }
  }

  async markUsed(id: string, usedAt: string, updatedAt: string): Promise<void> {
    const row = await this.findById(id);
    if (row) {
      row.used_at = usedAt;
      row.updated_at = updatedAt;
    }
  }

  async markResetTokenUsed(id: string, usedAt: string, updatedAt: string): Promise<void> {
    const row = await this.findById(id);
    if (row) {
      row.reset_token_used_at = usedAt;
      row.used_at = usedAt;
      row.updated_at = updatedAt;
    }
  }

  async countRecentForWhatsappNumber(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    _sinceIso: string,
  ): Promise<number> {
    return this.rows.filter((row) => row.whatsapp_number === whatsappNumber && row.purpose === purpose)
      .length;
  }

  async countRecentForIp(
    ipHash: string,
    purpose: AuthChallengePurpose,
    _sinceIso: string,
  ): Promise<number> {
    return this.rows.filter((row) => row.request_ip_hash === ipHash && row.purpose === purpose).length;
  }
}

export class FakeAuthAccountProvider implements AuthAccountProvider {
  readonly accounts = new Map<string, { id: string; email: string; password: string }>();
  readonly deleted: string[] = [];
  readonly passwordUpdates: Array<{ authUserId: string; password: string }> = [];
  readonly sessionRevocations: string[] = [];

  constructor(seed: Array<{ id: string; email: string; password: string }> = []) {
    for (const account of seed) {
      this.accounts.set(account.email.toLowerCase(), account);
    }
  }

  async createEmailPasswordAccount(input: {
    email: string;
    password: string;
  }): Promise<CreateAuthAccountResult> {
    const email = input.email.toLowerCase();
    if (this.accounts.has(email)) throw new AppError('INVALID_REQUEST');
    const account = { id: `auth-${this.accounts.size + 1}`, email, password: input.password };
    this.accounts.set(email, account);
    return { auth_user_id: account.id, email, created: true };
  }

  async deleteNewlyCreatedAccount(authUserId: string): Promise<void> {
    this.deleted.push(authUserId);
    for (const [email, account] of this.accounts.entries()) {
      if (account.id === authUserId) this.accounts.delete(email);
    }
  }

  async signInWithEmailPassword(email: string, password: string): Promise<AuthAccountSession> {
    const account = this.accounts.get(email.toLowerCase());
    if (!account || account.password !== password) throw new AppError('INVALID_CREDENTIALS');
    return {
      access_token: `access-${account.id}`,
      refresh_token: `refresh-${account.id}`,
      expires_in: 3600,
      token_type: 'bearer',
      user: { id: account.id, email: account.email },
    };
  }

  async updatePassword(authUserId: string, password: string): Promise<void> {
    const account = [...this.accounts.values()].find((row) => row.id === authUserId);
    if (!account) throw new AppError('INVALID_REQUEST');
    account.password = password;
    this.passwordUpdates.push({ authUserId, password });
  }

  async revokeSessionsForUser(authUserId: string): Promise<RevokeSessionsResult> {
    this.sessionRevocations.push(authUserId);
    return { revoked: true, reason: null };
  }
}

function toJobListItem(job: JobDetail): JobListItem {
  const normalized = job.description?.replace(/\s+/g, ' ').trim() ?? null;
  return {
    id: job.id,
    job_id: job.job_id,
    dedupe_key: job.dedupe_key,
    company_name: job.company_name,
    title: job.title,
    description_excerpt:
      normalized && normalized.length > 220 ? `${normalized.slice(0, 217)}...` : normalized,
    location: job.location,
    city: job.city,
    state: job.state,
    country: job.country,
    remote_status: job.remote_status,
    employment_type: job.employment_type,
    salary_min: job.salary_min,
    salary_max: job.salary_max,
    currency: job.currency,
    salary_period: job.salary_period,
    experience_min: job.experience_min,
    experience_max: job.experience_max,
    skills: job.skills,
    role_category: job.role_category,
    department: job.department,
    category: job.category,
    job_url: job.job_url,
    source_platform: job.source_platform,
    posted_at: job.posted_at,
    expires_at: job.expires_at,
    quality_score: job.quality_score,
    is_active: job.is_active,
    apply_supported: job.apply_supported,
    campuspe_direct: job.campuspe_direct,
  };
}

function includes(value: string | null, filter: string): boolean {
  return (value ?? '').toLowerCase().includes(filter.toLowerCase());
}

function isAvailable(job: JobDetail, nowIso: string): boolean {
  return job.is_active && (!job.expires_at || job.expires_at >= nowIso);
}

export class InMemoryJobRepository implements JobRepository {
  constructor(
    private readonly jobs: JobDetail[] = [],
    private readonly fail: 'list' | 'find' | undefined = undefined,
  ) {}

  async listAvailable(filters: JobListFilters, nowIso: string): Promise<PaginatedJobs> {
    if (this.fail === 'list') {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'listJobs' } });
    }

    const filtered = this.jobs.filter((job) => {
      if (!isAvailable(job, nowIso)) return false;
      if (filters.search) {
        const haystack = [
          job.title,
          job.company_name,
          job.description,
          job.role_category,
          job.department,
          job.team,
          job.category,
        ]
          .filter((value): value is string => typeof value === 'string')
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(filters.search.toLowerCase())) return false;
      }
      if (filters.city && !includes(job.city, filters.city)) return false;
      if (filters.state && !includes(job.state, filters.state)) return false;
      if (filters.country && !includes(job.country, filters.country)) return false;
      if (filters.location && !includes(job.location, filters.location)) return false;
      if (filters.remote_status && job.remote_status !== filters.remote_status) return false;
      if (filters.employment_type && job.employment_type !== filters.employment_type) return false;
      if (filters.role_category && !includes(job.role_category, filters.role_category)) return false;
      if (filters.department && !includes(job.department, filters.department)) return false;
      if (filters.category && !includes(job.category, filters.category)) return false;
      if (
        filters.experience_max !== undefined &&
        job.experience_min !== null &&
        job.experience_min > filters.experience_max
      ) {
        return false;
      }
      if (
        filters.minimum_salary !== undefined &&
        !(
          (job.salary_max !== null && job.salary_max >= filters.minimum_salary) ||
          (job.salary_min !== null && job.salary_min >= filters.minimum_salary)
        )
      ) {
        return false;
      }
      if (
        filters.skills &&
        !filters.skills.some((skill) =>
          (job.skills ?? []).some((jobSkill) => jobSkill.toLowerCase() === skill.toLowerCase()),
        )
      ) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (filters.sort) {
        case 'oldest':
          return (a.posted_at ?? '').localeCompare(b.posted_at ?? '');
        case 'quality':
          return (b.quality_score ?? -Infinity) - (a.quality_score ?? -Infinity);
        case 'company':
          return (a.company_name ?? '').localeCompare(b.company_name ?? '');
        case 'title':
          return (a.title ?? '').localeCompare(b.title ?? '');
        case 'newest':
        default:
          return (b.posted_at ?? '').localeCompare(a.posted_at ?? '');
      }
    });

    const from = (filters.page - 1) * filters.limit;
    return {
      items: filtered.slice(from, from + filters.limit).map(toJobListItem),
      page: filters.page,
      limit: filters.limit,
      total: filtered.length,
    };
  }

  async findById(id: string): Promise<JobDetail | null> {
    if (this.fail === 'find') {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findJob' } });
    }
    return this.jobs.find((job) => String(job.id) === id) ?? null;
  }

  async findByDedupeKey(dedupeKey: string): Promise<JobDetail | null> {
    if (this.fail === 'find') {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findJobByDedupeKey' } });
    }
    // Deliberately not filtered by is_active/expires_at here: the service
    // layer re-checks those independently, same as production.
    return this.jobs.find((job) => job.dedupe_key === dedupeKey) ?? null;
  }
}

/** Maps bearer token -> auth user id. Unknown tokens are rejected. */
export class FakeAuthProvider implements AuthProvider {
  readonly name = 'fake';

  constructor(private readonly tokens: Record<string, string>) {}

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    const userId = this.tokens[token];
    if (!userId) throw new AppError('AUTH_REQUIRED');
    return { userId };
  }
}

export interface RecordedN8nCall {
  payload: unknown;
  meta: N8nRequestMeta;
}

export class FakeN8nClient implements N8nClient {
  readonly calls: RecordedN8nCall[] = [];

  constructor(
    private readonly handler: (payload: unknown, meta: N8nRequestMeta) => Promise<N8nCallResult>,
  ) {}

  async triggerStudentAutoApply(payload: unknown, meta: N8nRequestMeta): Promise<N8nCallResult> {
    this.calls.push({ payload, meta });
    return this.handler(payload, meta);
  }
}

export function successfulN8nResponse(requestId: string, studentId: string): unknown {
  return {
    success: true,
    completed_with_errors: false,
    request_id: requestId,
    student_id: studentId,
    started_at: '2026-01-01T10:00:00.000Z',
    finished_at: '2026-01-01T10:01:00.000Z',
    jobs_checked: 200,
    eligible_jobs: 80,
    above_threshold: 15,
    queued: 10,
    attempted: 10,
    submitted: 7,
    manual_action_required: 1,
    needs_review: 1,
    failed: 1,
    already_applied: 2,
    applications: [
      {
        company_name: 'Stripe',
        title: 'Frontend Engineer',
        match_score: 88,
        status: 'submitted',
        application_method: 'campuspe_direct',
        source_platform: 'Greenhouse',
        external_application_id: null,
        failure_reason: null,
      },
    ],
  };
}

export function acceptedN8nAcknowledgement(requestId: string): unknown {
  return { accepted: true, request_id: requestId };
}

export interface TestHarnessOptions {
  students?: StudentRecord[];
  settings?: Map<string, AutoApplySettings>;
  applications?: ApplicationRecord[];
  jobs?: JobDetail[];
  jobRepository?: JobRepository;
  failJobs?: 'list' | 'find';
  failApplicationUpsert?: boolean;
  supportedAtsAdapters?: SupportedAtsAdapter[];
  browserExecutor?: BrowserExecutor;
  allowLocalhostApplicationUrls?: boolean;
  whatsAppClient?: WhatsAppClient;
  authAccounts?: FakeAuthAccountProvider;
  authChallenges?: InMemoryAuthChallengeRepository;
  whatsappEnabled?: boolean;
  failStudentCreate?: boolean;
  tokens?: Record<string, string>;
  n8nHandler?: (payload: unknown, meta: N8nRequestMeta) => Promise<N8nCallResult>;
  maxConcurrentRunsPerStudent?: number;
  requireProfileReadiness?: boolean;
  staleTimeoutMs?: number;
}

export interface TestHarness {
  deps: AppDependencies;
  requests: InMemoryRequestRepository;
  n8nClient: FakeN8nClient;
  notifications: InMemoryApplicationNotificationRepository;
  whatsAppClient: WhatsAppClient;
  authAccounts: FakeAuthAccountProvider;
  authChallenges: InMemoryAuthChallengeRepository;
}

export function createHarness(options: TestHarnessOptions = {}): TestHarness {
  const logger = createLogger('silent');
  const students = options.students ?? [makeStudent()];
  const settings = options.settings ?? new Map([[students[0]!.student_id, makeSettings()]]);

  const studentRepository = new InMemoryStudentRepository(
    students,
    options.failStudentCreate ? 'create' : undefined,
  );
  const authChallengeRepository = options.authChallenges ?? new InMemoryAuthChallengeRepository();
  const settingsRepository = new InMemorySettingsRepository(settings);
  const requestRepository = new InMemoryRequestRepository();
  const applicationRepository = new InMemoryApplicationRepository(
    options.applications ?? [],
    options.failApplicationUpsert ? 'upsert' : undefined,
  );
  const notificationRepository = new InMemoryApplicationNotificationRepository();
  const jobRepository =
    options.jobRepository ?? new InMemoryJobRepository(options.jobs ?? [], options.failJobs);

  const n8nClient = new FakeN8nClient(
    options.n8nHandler ??
      (async (payload) => {
        const typed = payload as { request_id: string };
        return {
          body: acceptedN8nAcknowledgement(typed.request_id),
          statusCode: 200,
          durationMs: 12,
        };
      }),
  );

  const studentService = new StudentService(studentRepository);
  const settingsService = new AutoApplySettingsService(settingsRepository);
  const n8nService = new N8nService(n8nClient, logger, fixedClock);
  const applicationService = new ApplicationService(applicationRepository);
  const whatsAppClient = options.whatsAppClient ?? new FakeWhatsAppClient();
  const authAccounts =
    options.authAccounts ??
    new FakeAuthAccountProvider([
      { id: 'auth-user-1', email: 'asha@example.com', password: 'correct-password' },
    ]);
  const jobService = new JobService(jobRepository, fixedClock);

  const autoApplyService = new AutoApplyService(
    {
      requests: requestRepository,
      settingsService,
      studentService,
      n8nService,
      audit: new AuditService(logger),
      clock: fixedClock,
    },
    {
      maxConcurrentRunsPerStudent: options.maxConcurrentRunsPerStudent ?? 1,
      requireProfileReadiness: options.requireProfileReadiness ?? true,
      staleTimeoutMs: options.staleTimeoutMs ?? 7_200_000,
    },
  );

  const deps: AppDependencies = {
    logger,
    clock: fixedClock,
    authProvider: new FakeAuthProvider(options.tokens ?? { 'token-1': 'auth-user-1' }),
    authService: new AuthService(
      {
        students: studentRepository,
        challenges: authChallengeRepository,
        authAccounts,
        whatsAppClient,
        clock: fixedClock,
        logger,
      },
      {
        otpPepper: 'test-otp-pepper-0123456789abcdef',
        otpTtlSeconds: 300,
        otpMaxAttempts: 5,
        resendCooldownSeconds: 30,
        resetTokenTtlSeconds: 600,
        numberRateLimitPerHour: 5,
        ipRateLimitPerHour: 25,
      },
    ),
    studentService,
    settingsService,
    autoApplyService,
    applicationService,
    applicationNotificationService: new ApplicationNotificationService({
      applicationService,
      studentService,
      notifications: notificationRepository,
      whatsAppClient,
      clock: fixedClock,
      enabled: options.whatsappEnabled ?? true,
    }),
    jobService,
    campuspeDirectApplyService: new CampuspeDirectApplyService({
      studentService,
      jobService,
      applicationService,
      clock: fixedClock,
    }),
    supportedAtsApplyService: new SupportedAtsApplyService(
      {
        studentService,
        jobService,
        applicationService,
        clock: fixedClock,
      },
      options.supportedAtsAdapters ?? [],
    ),
    browserAutoSubmitService: new BrowserAutoSubmitService(
      {
        studentService,
        jobService,
        applicationService,
        requests: requestRepository,
        clock: fixedClock,
        allowLocalhostApplicationUrls: options.allowLocalhostApplicationUrls === true,
      },
      options.browserExecutor ?? {
        submit: async () => ({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: 'browser_executor_not_configured',
        }),
      },
    ),
    requests: requestRepository,
    options: {
      corsAllowedOrigins: ['http://localhost:3000'],
      n8nSigningSecret: '0123456789abcdef0123456789abcdef',
    },
  };

  return {
    deps,
    requests: requestRepository,
    n8nClient,
    notifications: notificationRepository,
    whatsAppClient,
    authAccounts,
    authChallenges: authChallengeRepository,
  };
}

export async function createTestApp(options: TestHarnessOptions = {}) {
  const harness = createHarness(options);
  const app = await buildApp(harness.deps);
  await app.ready();
  return { app, ...harness };
}
