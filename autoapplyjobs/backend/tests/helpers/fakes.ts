import { buildApp } from '../../src/app';
import type { AppDependencies } from '../../src/container';
import { ACTIVE_AUTO_APPLY_STATUSES } from '../../src/config/constants';
import type { AutoApplyRequestStatus } from '../../src/config/constants';
import type { ApplicationRepository } from '../../src/repositories/application.repository';
import type { AutoApplyRequestRepository } from '../../src/repositories/auto-apply-request.repository';
import type { AutoApplySettingsRepository } from '../../src/repositories/auto-apply-settings.repository';
import type { StudentRepository } from '../../src/repositories/student.repository';
import { ApplicationService } from '../../src/services/application.service';
import { AuditService } from '../../src/services/audit.service';
import { AutoApplySettingsService } from '../../src/services/auto-apply-settings.service';
import { AutoApplyService } from '../../src/services/auto-apply.service';
import { N8nService } from '../../src/services/n8n.service';
import { StudentService } from '../../src/services/student.service';
import type {
  ApplicationListFilters,
  ApplicationRecord,
  Paginated,
} from '../../src/types/application.types';
import type { AuthProvider, AuthenticatedUser } from '../../src/types/auth.types';
import type {
  AutoApplyRequestRecord,
  AutoApplySettings,
  CompleteAutoApplyRequestInput,
  CreateAutoApplyRequestInput,
  StudentRecord,
} from '../../src/types/auto-apply.types';
import type { N8nCallResult, N8nClient, N8nRequestMeta } from '../../src/types/n8n.types';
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

export class InMemoryStudentRepository implements StudentRepository {
  constructor(private readonly students: StudentRecord[]) {}

  async findByAuthUserId(authUserId: string): Promise<StudentRecord | null> {
    return this.students.find((student) => student.auth_user_id === authUserId) ?? null;
  }

  async findByStudentId(studentId: string): Promise<StudentRecord | null> {
    return this.students.find((student) => student.student_id === studentId) ?? null;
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

  async countStartedSince(studentId: string, sinceIso: string): Promise<number> {
    return this.rows.filter(
      (row) => row.student_id === studentId && row.started_at >= sinceIso,
    ).length;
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

  async updateStatus(requestId: string, status: AutoApplyRequestStatus): Promise<void> {
    const record = this.rows.find((row) => row.request_id === requestId);
    if (record) record.status = status;
  }
}

export class InMemoryApplicationRepository implements ApplicationRepository {
  constructor(private readonly applications: ApplicationRecord[] = []) {}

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
          application.id === applicationId && application.student_id === studentId,
      ) ?? null
    );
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

export interface TestHarnessOptions {
  students?: StudentRecord[];
  settings?: Map<string, AutoApplySettings>;
  applications?: ApplicationRecord[];
  tokens?: Record<string, string>;
  n8nHandler?: (payload: unknown, meta: N8nRequestMeta) => Promise<N8nCallResult>;
  maxRunsPerHour?: number;
  maxConcurrentRunsPerStudent?: number;
  requireProfileReadiness?: boolean;
}

export interface TestHarness {
  deps: AppDependencies;
  requests: InMemoryRequestRepository;
  n8nClient: FakeN8nClient;
}

export function createHarness(options: TestHarnessOptions = {}): TestHarness {
  const logger = createLogger('silent');
  const students = options.students ?? [makeStudent()];
  const settings = options.settings ?? new Map([[students[0]!.student_id, makeSettings()]]);

  const studentRepository = new InMemoryStudentRepository(students);
  const settingsRepository = new InMemorySettingsRepository(settings);
  const requestRepository = new InMemoryRequestRepository();
  const applicationRepository = new InMemoryApplicationRepository(options.applications ?? []);

  const n8nClient = new FakeN8nClient(
    options.n8nHandler ??
      (async (payload) => {
        const typed = payload as { request_id: string; student_id: string };
        return {
          body: successfulN8nResponse(typed.request_id, typed.student_id),
          statusCode: 200,
          durationMs: 12,
        };
      }),
  );

  const studentService = new StudentService(studentRepository);
  const settingsService = new AutoApplySettingsService(settingsRepository);
  const n8nService = new N8nService(n8nClient, logger, fixedClock);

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
    },
  );

  const deps: AppDependencies = {
    logger,
    clock: fixedClock,
    authProvider: new FakeAuthProvider(options.tokens ?? { 'token-1': 'auth-user-1' }),
    studentService,
    settingsService,
    autoApplyService,
    applicationService: new ApplicationService(applicationRepository),
    requests: requestRepository,
    options: {
      corsAllowedOrigins: ['http://localhost:3000'],
      maxRunsPerHour: options.maxRunsPerHour ?? 3,
    },
  };

  return { deps, requests: requestRepository, n8nClient };
}

export async function createTestApp(options: TestHarnessOptions = {}) {
  const harness = createHarness(options);
  const app = await buildApp(harness.deps);
  await app.ready();
  return { app, ...harness };
}
