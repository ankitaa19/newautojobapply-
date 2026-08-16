import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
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
const ROUTE = '/internal/n8n/campuspe-direct-apply';

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    type: 'campuspe_direct',
    application_key: 'student-1:job-key-1',
    request_id: 'req-1',
    student_id: 'student-1',
    job_dedupe_key: 'job-key-1',
    job: {
      title: 'Frontend Engineer',
      company_name: 'CampusPe',
      job_url: 'https://jobs.campuspe.com/frontend',
      source_platform: 'CampusPe',
      match_score: 88,
    },
    student: {
      full_name: 'Asha Rao',
      email: 'asha@example.com',
      phone: null,
      resume_url: null,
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

const directJob = makeJob({
  id: 1,
  dedupe_key: 'job-key-1',
  company_name: 'CampusPe',
  title: 'Frontend Engineer',
  source_platform: 'CampusPe',
  campuspe_direct: true,
  is_active: true,
  expires_at: '2026-02-01T09:00:00.000Z',
});

async function harnessApp(options: TestHarnessOptions = {}) {
  const harness = await createTestApp({ jobs: [directJob], ...options });
  app = harness.app;
  return harness;
}

describe(`POST ${ROUTE}`, () => {
  it('submits successfully for a valid HMAC + valid campuspe_direct job', async () => {
    const harness = await harnessApp();

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      submitted: true,
      status: 'submitted',
      application_id: 'student-1:job-key-1',
      confirmed: true,
    });

    const record = await harness.deps.applicationService.getByApplicationKey(
      'student-1:job-key-1',
    );
    expect(record).toMatchObject({
      student_id: 'student-1',
      job_dedupe_key: 'job-key-1',
      status: 'submitted',
      submitted: true,
      application_method: 'campuspe_direct',
    });
  });

  it('rejects an invalid HMAC signature', async () => {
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

  it('rejects a stale timestamp', async () => {
    await harnessApp();
    const payload = basePayload();

    const response = await app!.inject(
      signedRequest(payload, { timestamp: String(Math.floor(FIXED_NOW.getTime() / 1000) - 600) }),
    );

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('N8N_CALLBACK_REJECTED');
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

  it('returns not_campuspe_direct when the job is not flagged for direct apply', async () => {
    await harnessApp({
      jobs: [makeJob({ dedupe_key: 'job-key-1', campuspe_direct: false, is_active: true })],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe('NOT_CAMPUSPE_DIRECT');
  });

  it('returns job_inactive for an inactive job', async () => {
    await harnessApp({
      jobs: [makeJob({ dedupe_key: 'job-key-1', campuspe_direct: true, is_active: false })],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(410);
    expect(response.json().code).toBe('JOB_INACTIVE');
  });

  it('returns job_expired for an expired job', async () => {
    await harnessApp({
      jobs: [
        makeJob({
          dedupe_key: 'job-key-1',
          campuspe_direct: true,
          is_active: true,
          expires_at: '2025-01-01T00:00:00.000Z',
        }),
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(410);
    expect(response.json().code).toBe('JOB_EXPIRED');
  });

  it('returns already_applied when another active application exists for the same student+job', async () => {
    await harnessApp({
      applications: [
        {
          application_key: 'student-1:job-key-1:legacy',
          student_id: 'student-1',
          request_id: 'earlier-req',
          job_dedupe_key: 'job-key-1',
          company_name: 'CampusPe',
          title: 'Frontend Engineer',
          job_url: null,
          match_score: null,
          status: 'submitted',
          submitted: true,
          application_method: 'campuspe_direct',
          source_platform: 'CampusPe',
          external_application_id: null,
          failure_reason: null,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
          submitted_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe('ALREADY_APPLIED');
  });

  it('rejects a malformed request body', async () => {
    await harnessApp();

    const response = await app!.inject(
      signedRequest({ type: 'campuspe_direct', request_id: 'req-1' }),
    );

    expect(response.statusCode).toBe(400);
  });

  it('does not fabricate success when persistence fails', async () => {
    await harnessApp({ failApplicationUpsert: true });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(500);
    expect(response.json().code).toBe('PERSISTENCE_FAILURE');
    expect(response.json().submitted).not.toBe(true);
  });

  it('is idempotent on retry of an already-submitted application_key', async () => {
    const harness = await harnessApp();

    const first = await app!.inject(signedRequest(basePayload()));
    expect(first.statusCode).toBe(200);

    const second = await app!.inject(signedRequest(basePayload()));
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({
      submitted: true,
      status: 'submitted',
      application_id: 'student-1:job-key-1',
      idempotent_replay: true,
    });

    // Exactly one canonical row - no duplicate application created.
    const all = await harness.deps.applicationService.listForStudent('student-1', {
      page: 1,
      limit: 10,
    });
    expect(all.items.filter((item) => item.job_dedupe_key === 'job-key-1')).toHaveLength(1);
  });
});
