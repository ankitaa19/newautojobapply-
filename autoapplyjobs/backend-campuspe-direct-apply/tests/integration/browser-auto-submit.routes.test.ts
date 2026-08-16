import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
import type { BrowserExecutor } from '../../src/services/browser-auto-submit.service';
import {
  createTestApp,
  FIXED_NOW,
  makeJob,
  type TestHarnessOptions,
} from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const SIGNING_SECRET = '0123456789abcdef0123456789abcdef';
const ROUTE = '/internal/n8n/browser-auto-submit';

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    type: 'browser_auto_submit',
    application_key: 'student-1:job-key-1',
    request_id: 'req-1',
    student_id: 'student-1',
    job_dedupe_key: 'job-key-1',
    job: {
      title: 'Frontend Engineer',
      company_name: 'Stripe',
      job_url: 'https://jobs.example.com/stripe/frontend',
      source_platform: 'careers_page',
      match_score: 88,
    },
    student: {
      full_name: 'Asha Rao',
      email: 'asha@example.com',
      phone: '+919999999999',
      resume_url: 'https://files.example.com/resume.pdf',
    },
    resume_url: 'https://files.example.com/resume.pdf',
    answer_bank: {
      phone: '+919999999999',
      graduation_year: 2026,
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

const browserJob = makeJob({
  dedupe_key: 'job-key-1',
  source_platform: 'careers_page',
  job_url: 'https://jobs.example.com/stripe/frontend',
  apply_supported: false,
  campuspe_direct: false,
  is_active: true,
  expires_at: '2026-02-01T09:00:00.000Z',
});

async function harnessApp(options: TestHarnessOptions = {}) {
  const harness = await createTestApp({ jobs: [browserJob], ...options });
  await harness.requests.create({
    request_id: 'req-1',
    student_id: 'student-1',
    idempotency_key: 'idem-1',
    settings: {
      match_threshold: 75,
      max_applications: 20,
      preferred_locations: ['Bengaluru'],
      employment_types: ['full_time'],
      remote_preference: 'any',
      minimum_salary: null,
    },
    status: 'running',
    started_at: FIXED_NOW.toISOString(),
  });
  app = harness.app;
  return harness;
}

describe(`POST ${ROUTE}`, () => {
  it('records submitted only when the browser executor returns confirmed success', async () => {
    const executor: BrowserExecutor = {
      submit: async () => ({
        status: 'submitted',
        submitted: true,
        confirmed: true,
        external_application_id: 'external-1',
      }),
    };
    const harness = await harnessApp({ browserExecutor: executor });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
      external_application_id: 'external-1',
    });
    await expect(
      harness.deps.applicationService.getByApplicationKey('student-1:job-key-1'),
    ).resolves.toMatchObject({
      status: 'submitted',
      submitted: true,
      application_method: 'browser_auto_submit',
      external_application_id: 'external-1',
    });
  });

  it('does not mark submitted when confirmation is ambiguous', async () => {
    await harnessApp({
      browserExecutor: {
        submit: async () => ({
          status: 'submitted',
          submitted: true,
          confirmed: false,
          failure_reason: 'confirmation_not_detected',
        }),
      },
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'submitted',
      submitted: false,
      confirmed: false,
      failure_reason: 'confirmation_not_detected',
    });
  });

  it('returns manual action for blocker jobs without calling the executor', async () => {
    let calls = 0;
    await harnessApp({
      jobs: [makeJob({ ...browserJob, has_captcha: true })],
      browserExecutor: {
        submit: async () => {
          calls += 1;
          throw new Error('should not run');
        },
      },
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'manual_action_required',
      submitted: false,
      failure_reason: 'captcha_or_antibot',
    });
    expect(calls).toBe(0);
  });

  it('rejects private/internal destination URLs', async () => {
    await harnessApp({
      jobs: [makeJob({ ...browserJob, job_url: 'http://127.0.0.1/admin' })],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('INVALID_REQUEST');
  });

  it('rejects a bad signature', async () => {
    await harnessApp();
    const payload = basePayload();
    const rawBody = JSON.stringify(payload);

    const response = await app!.inject({
      method: 'POST',
      url: ROUTE,
      headers: {
        'content-type': 'application/json',
        [HEADER_TIMESTAMP]: String(Math.floor(FIXED_NOW.getTime() / 1000)),
        [HEADER_REQUEST_ID]: payload.request_id,
        [HEADER_SIGNATURE]: 'deadbeef'.repeat(8),
      },
      payload: rawBody,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('N8N_CALLBACK_REJECTED');
  });

  it('returns cancelled without starting browser work when the run was cancelled', async () => {
    const harness = await harnessApp();
    await harness.requests.cancelActiveForStudent('req-1', 'student-1', FIXED_NOW.toISOString());

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'cancelled',
      submitted: false,
      failure_reason: 'request_cancelled',
    });
  });

  it('replays confirmed submissions idempotently and never re-submits', async () => {
    let calls = 0;
    const harness = await harnessApp({
      browserExecutor: {
        submit: async () => {
          calls += 1;
          return {
            status: 'submitted',
            submitted: true,
            confirmed: true,
            external_application_id: 'ext-confirmed',
          };
        },
      },
    });

    const first = await app!.inject(signedRequest(basePayload()));
    expect(first.json()).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });

    const second = await app!.inject(signedRequest(basePayload()));
    expect(second.json()).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
      idempotent_replay: true,
      external_application_id: 'ext-confirmed',
    });
    expect(calls).toBe(1);
    await expect(
      harness.deps.applicationService.getByApplicationKey('student-1:job-key-1'),
    ).resolves.toMatchObject({
      status: 'submitted',
      submitted: true,
      external_application_id: 'ext-confirmed',
    });
  });

  it('retries a previous needs_review result with the improved executor', async () => {
    let calls = 0;
    const harness = await harnessApp({
      browserExecutor: {
        submit: async () => {
          calls += 1;
          if (calls === 1) {
            return {
              status: 'needs_review',
              submitted: false,
              confirmed: false,
              failure_reason: 'missing_required_answer',
            };
          }
          return {
            status: 'submitted',
            submitted: true,
            confirmed: true,
            external_application_id: 'ext-retry',
          };
        },
      },
    });

    const first = await app!.inject(signedRequest(basePayload()));
    expect(first.json()).toMatchObject({
      status: 'needs_review',
      submitted: false,
      failure_reason: 'missing_required_answer',
    });

    const second = await app!.inject(signedRequest(basePayload()));
    expect(second.json()).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
      external_application_id: 'ext-retry',
    });
    expect(calls).toBe(2);
    await expect(
      harness.deps.applicationService.getByApplicationKey('student-1:job-key-1'),
    ).resolves.toMatchObject({
      status: 'submitted',
      submitted: true,
    });
  });

  it('allows controlled retry of previous manual_action_required without duplicating confirmed rows', async () => {
    let calls = 0;
    await harnessApp({
      browserExecutor: {
        submit: async () => {
          calls += 1;
          if (calls === 1) {
            return {
              status: 'manual_action_required',
              submitted: false,
              confirmed: false,
              failure_reason: 'login_required',
            };
          }
          return {
            status: 'manual_action_required',
            submitted: false,
            confirmed: false,
            failure_reason: 'login_required',
          };
        },
      },
    });

    const first = await app!.inject(signedRequest(basePayload()));
    expect(first.json()).toMatchObject({
      status: 'manual_action_required',
      failure_reason: 'login_required',
    });

    const second = await app!.inject(signedRequest(basePayload()));
    expect(second.json()).toMatchObject({
      status: 'manual_action_required',
      failure_reason: 'login_required',
      submitted: false,
      confirmed: false,
    });
    expect(second.json().idempotent_replay).not.toBe(true);
    expect(calls).toBe(2);
  });
});
