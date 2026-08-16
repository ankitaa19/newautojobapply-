import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
import type { SupportedAtsAdapter } from '../../src/services/supported-ats-apply.service';
import { AppError } from '../../src/utils/errors';
import {
  createTestApp,
  FIXED_NOW,
  makeJob,
  makeStudent,
  type TestHarnessOptions,
} from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const SIGNING_SECRET = '0123456789abcdef0123456789abcdef';
const ROUTE = '/internal/n8n/supported-ats-apply';

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    type: 'supported_ats',
    source_platform: 'Greenhouse',
    provider_hint: 'greenhouse',
    source_job_id: '123456',
    capability_verified: true,
    application_key: 'student-1:job-key-1',
    request_id: 'req-1',
    student_id: 'student-1',
    job_dedupe_key: 'job-key-1',
    job: {
      title: 'Frontend Engineer',
      company_name: 'Stripe',
      job_url: 'https://job-boards.greenhouse.io/stripe/jobs/123456',
      source_platform: 'Greenhouse',
      source_job_id: '123456',
      match_score: 88,
      screening_questions: [],
    },
    student: {
      full_name: 'Asha Rao',
      email: 'asha@example.com',
      phone: null,
      resume_url: 'https://files.example.com/resume.pdf',
    },
    policy: {
      bypass_captcha: false,
      bypass_login: false,
      bypass_mfa: false,
      bypass_assessment: false,
    },
    ...overrides,
  };
}

function signedRequest(payload: unknown, opts: { requestId?: string; timestamp?: string } = {}) {
  const rawBody = JSON.stringify(payload);
  const requestId = opts.requestId ?? (payload as { request_id: string }).request_id;
  const timestamp = opts.timestamp ?? String(Math.floor(FIXED_NOW.getTime() / 1000));
  return {
    method: 'POST' as const,
    url: ROUTE,
    headers: {
      'content-type': 'application/json',
      [HEADER_TIMESTAMP]: timestamp,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_SIGNATURE]: createN8nSignature(SIGNING_SECRET, { timestamp, requestId, rawBody }),
    },
    payload: rawBody,
  };
}

const supportedJob = makeJob({
  id: 1,
  dedupe_key: 'job-key-1',
  source_platform: 'Greenhouse',
  source_job_id: '123456',
  job_url: 'https://job-boards.greenhouse.io/stripe/jobs/123456',
  apply_supported: true,
  campuspe_direct: false,
  is_active: true,
  expires_at: '2026-02-01T09:00:00.000Z',
});

function greenhouseAdapter(
  submit: SupportedAtsAdapter['submit'],
  requiresResumeUrl = false,
): SupportedAtsAdapter {
  return {
    provider: 'greenhouse',
    requiresResumeUrl,
    submit,
  };
}

async function harnessApp(options: TestHarnessOptions = {}) {
  const harness = await createTestApp({ jobs: [supportedJob], ...options });
  app = harness.app;
  return harness;
}

describe(`POST ${ROUTE}`, () => {
  it('returns a controlled review result for a valid signed request with no configured provider adapter', async () => {
    const harness = await harnessApp();

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      submitted: false,
      status: 'needs_review',
      application_id: 'student-1:job-key-1',
      provider: 'greenhouse',
      provider_detected: true,
      failure_reason: 'provider_not_configured',
    });

    const record = await harness.deps.applicationService.getByApplicationKey(
      'student-1:job-key-1',
    );
    expect(record).toMatchObject({
      student_id: 'student-1',
      job_dedupe_key: 'job-key-1',
      status: 'needs_review',
      submitted: false,
      application_method: 'supported_ats',
      source_platform: 'Greenhouse',
      external_application_id: null,
      failure_reason: 'provider_not_configured',
    });
  });

  it('rejects a bad signature', async () => {
    await harnessApp();
    const payload = basePayload();
    const rawBody = JSON.stringify(payload);
    const timestamp = String(Math.floor(FIXED_NOW.getTime() / 1000));

    const response = await app!.inject({
      method: 'POST',
      url: ROUTE,
      headers: {
        'content-type': 'application/json',
        [HEADER_TIMESTAMP]: timestamp,
        [HEADER_REQUEST_ID]: payload.request_id,
        [HEADER_SIGNATURE]: 'deadbeef'.repeat(8),
      },
      payload: rawBody,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('N8N_CALLBACK_REJECTED');
  });

  it('rejects a missing signature', async () => {
    await harnessApp();
    const payload = basePayload();

    const response = await app!.inject({
      method: 'POST',
      url: ROUTE,
      headers: {
        'content-type': 'application/json',
        [HEADER_TIMESTAMP]: String(Math.floor(FIXED_NOW.getTime() / 1000)),
        [HEADER_REQUEST_ID]: payload.request_id,
      },
      payload: JSON.stringify(payload),
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('N8N_CALLBACK_REJECTED');
  });

  it('rejects a stale signature timestamp', async () => {
    await harnessApp();

    const response = await app!.inject(
      signedRequest(basePayload(), {
        timestamp: String(Math.floor(FIXED_NOW.getTime() / 1000) - 600),
      }),
    );

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('N8N_CALLBACK_REJECTED');
  });

  it('rejects a malformed body', async () => {
    await harnessApp();

    const response = await app!.inject(
      signedRequest({ type: 'supported_ats', request_id: 'req-1' }),
    );

    expect(response.statusCode).toBe(400);
  });

  it('returns student_not_found when the student does not exist', async () => {
    await harnessApp({ students: [makeStudent({ student_id: 'someone-else' })] });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe('STUDENT_NOT_FOUND');
  });

  it('returns job_not_found when the job dedupe key does not exist', async () => {
    await harnessApp();

    const response = await app!.inject(
      signedRequest(basePayload({ application_key: 'student-1:unknown-job', job_dedupe_key: 'unknown-job' })),
    );

    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe('JOB_NOT_FOUND');
  });

  it('returns job_inactive for an inactive job', async () => {
    await harnessApp({ jobs: [makeJob({ dedupe_key: 'job-key-1', is_active: false })] });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(410);
    expect(response.json().code).toBe('JOB_INACTIVE');
  });

  it('returns job_expired for an expired job', async () => {
    await harnessApp({
      jobs: [
        makeJob({
          dedupe_key: 'job-key-1',
          is_active: true,
          expires_at: '2025-01-01T00:00:00.000Z',
        }),
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(410);
    expect(response.json().code).toBe('JOB_EXPIRED');
  });

  it('returns a controlled review result when supported ATS capability is unverified', async () => {
    await harnessApp({
      jobs: [makeJob({ dedupe_key: 'job-key-1', source_platform: 'Greenhouse', apply_supported: false })],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'needs_review',
      submitted: false,
      failure_reason: 'supported_ats_not_verified',
    });
  });

  it('returns already_applied when another active application exists for the same student and job', async () => {
    await harnessApp({
      applications: [
        {
          application_key: 'student-1:job-key-1:legacy',
          student_id: 'student-1',
          request_id: 'earlier-req',
          job_dedupe_key: 'job-key-1',
          company_name: 'Stripe',
          title: 'Frontend Engineer',
          job_url: null,
          match_score: null,
          status: 'submitted',
          submitted: true,
          application_method: 'supported_ats',
          source_platform: 'Greenhouse',
          external_application_id: 'ext-existing',
          failure_reason: null,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
          submitted_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'already_applied',
      submitted: false,
      external_application_id: 'ext-existing',
      failure_reason: 'active_application_exists',
    });
  });

  it('is idempotent on retry of a previous controlled result', async () => {
    await harnessApp();

    const first = await app!.inject(signedRequest(basePayload()));
    expect(first.statusCode).toBe(200);

    const second = await app!.inject(signedRequest(basePayload()));
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({
      status: 'needs_review',
      submitted: false,
      idempotent_replay: true,
    });
  });

  it('records submitted only when a configured adapter reports a real accepted submission', async () => {
    const harness = await harnessApp({
      supportedAtsAdapters: [
        greenhouseAdapter(async () => ({
          status: 'submitted',
          submitted: true,
          external_application_id: 'gh-app-1',
        })),
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
      external_application_id: 'gh-app-1',
    });

    const record = await harness.deps.applicationService.getByApplicationKey(
      'student-1:job-key-1',
    );
    expect(record).toMatchObject({
      status: 'submitted',
      submitted: true,
      external_application_id: 'gh-app-1',
      submitted_at: '2026-01-01T10:00:00.000Z',
    });
  });

  it('records provider rejection without fabricating submission success', async () => {
    await harnessApp({
      supportedAtsAdapters: [
        greenhouseAdapter(async () => ({
          status: 'failed',
          submitted: false,
          failure_reason: 'provider_rejected',
        })),
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'failed',
      submitted: false,
      failure_reason: 'provider_rejected',
    });
  });

  it('records provider timeout as failed without throwing the workflow off the controlled path', async () => {
    await harnessApp({
      supportedAtsAdapters: [
        greenhouseAdapter(async () => {
          throw new AppError('N8N_TIMEOUT');
        }),
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'failed',
      submitted: false,
      failure_reason: 'provider_timeout',
    });
  });

  it('returns needs_review when a configured provider requires a resume URL that is missing', async () => {
    await harnessApp({
      supportedAtsAdapters: [
        greenhouseAdapter(async () => ({
          status: 'submitted',
          submitted: true,
        }), true),
      ],
    });

    const response = await app!.inject(
      signedRequest(basePayload({ student: { full_name: 'Asha Rao', email: 'asha@example.com' } })),
    );

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'needs_review',
      submitted: false,
      failure_reason: 'missing_resume_url',
    });
  });

  it('returns manual_action_required for stored security blockers', async () => {
    await harnessApp({
      jobs: [makeJob({ dedupe_key: 'job-key-1', apply_supported: true, has_captcha: true })],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'manual_action_required',
      submitted: false,
      failure_reason: 'captcha_or_antibot',
    });
  });
});
