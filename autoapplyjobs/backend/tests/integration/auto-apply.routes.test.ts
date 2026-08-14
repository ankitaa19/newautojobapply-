import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { AppError } from '../../src/utils/errors';
import { isUuid } from '../../src/utils/ids';
import {
  createTestApp,
  makeSettings,
  makeStudent,
  successfulN8nResponse,
} from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const AUTH = { authorization: 'Bearer token-1' };

describe('POST /api/auto-apply/start', () => {
  it('requires authentication', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({ method: 'POST', url: '/api/auto-apply/start', payload: {} });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ success: false, code: 'AUTH_REQUIRED' });
  });

  it('rejects an unknown bearer token', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: { authorization: 'Bearer forged' },
      payload: {},
    });

    expect(response.statusCode).toBe(401);
  });

  it('ignores any student_id sent by the frontend and uses the session identity', async () => {
    const harness = await createTestApp({
      students: [makeStudent(), makeStudent({ student_id: 'student-2', auth_user_id: 'auth-2' })],
      settings: new Map([
        ['student-1', makeSettings()],
        ['student-2', makeSettings()],
      ]),
    });
    app = harness.app;

    const spoofed = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: { student_id: 'student-2' },
    });
    expect(spoofed.statusCode).toBe(400);
    expect(spoofed.json().code).toBe('INVALID_SETTINGS');

    const allowed = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });
    expect(allowed.statusCode).toBe(200);
    expect(
      (harness.n8nClient.calls[0]!.payload as { student_id: string }).student_id,
    ).toBe('student-1');
  });

  it.each([
    ['match_threshold', { match_threshold: 140 }],
    ['max_applications', { max_applications: 99 }],
    ['remote_preference', { remote_preference: 'space-station' }],
    ['employment_types', { employment_types: ['gig'] }],
  ])('rejects an invalid %s', async (_name, payload) => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('INVALID_SETTINGS');
    expect(harness.n8nClient.calls).toHaveLength(0);
  });

  it('rejects a student whose Auto Apply is disabled', async () => {
    const harness = await createTestApp({
      students: [makeStudent({ auto_apply_enabled: false })],
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe('AUTO_APPLY_DISABLED');
    expect(harness.n8nClient.calls).toHaveLength(0);
  });

  it('rejects an incomplete profile with 422', async () => {
    const harness = await createTestApp({
      students: [
        makeStudent({
          resume_text: null,
          skills: [],
          education: null,
          experience: null,
          preferred_roles: [],
        }),
      ],
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      success: false,
      code: 'AUTO_APPLY_PROFILE_INCOMPLETE',
    });
  });

  it('generates a request_id, signs one n8n call and normalizes the response', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: { match_threshold: 80, preferred_locations: ['Pune'] },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(isUuid(body.request_id)).toBe(true);
    expect(body).toMatchObject({
      success: true,
      status: 'completed',
      summary: { jobs_checked: 200, submitted: 7, failed: 1, already_applied: 2 },
    });
    expect(body.applications[0]).toMatchObject({ company_name: 'Stripe', status: 'submitted' });

    expect(harness.n8nClient.calls).toHaveLength(1);
    expect(harness.n8nClient.calls[0]!.payload).toEqual({
      student_id: 'student-1',
      auto_apply: true,
      match_threshold: 80,
      max_applications: 20,
      preferred_locations: ['Pune'],
      employment_types: ['full_time'],
      remote_preference: 'any',
      minimum_salary: null,
      request_id: body.request_id,
    });
    expect(JSON.stringify(body)).not.toContain('n8n');
  });

  it('marks a run with workflow errors as partial_success', async () => {
    const harness = await createTestApp({
      n8nHandler: async (payload) => {
        const typed = payload as { request_id: string; student_id: string };
        return {
          body: {
            ...(successfulN8nResponse(typed.request_id, typed.student_id) as object),
            completed_with_errors: true,
          },
          statusCode: 200,
          durationMs: 4,
        };
      },
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });

    expect(response.json().status).toBe('partial_success');
  });

  it('replays the same run for a repeated Idempotency-Key (double click)', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const headers = { ...AUTH, 'idempotency-key': 'click-1' };
    const first = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers,
      payload: {},
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers,
      payload: {},
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(second.json().request_id).toBe(first.json().request_id);
    expect(second.json().idempotent_replay).toBe(true);
    expect(harness.n8nClient.calls).toHaveLength(1);
    expect(harness.requests.rows).toHaveLength(1);
  });

  it('rejects a concurrent run for the same student', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    const harness = await createTestApp({
      n8nHandler: async (payload) => {
        markStarted?.();
        await gate;
        const typed = payload as { request_id: string; student_id: string };
        return {
          body: successfulN8nResponse(typed.request_id, typed.student_id),
          statusCode: 200,
          durationMs: 1,
        };
      },
    });
    app = harness.app;

    const inFlight = app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: { ...AUTH, 'idempotency-key': 'run-a' },
      payload: {},
    });
    await started;

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: { ...AUTH, 'idempotency-key': 'run-b' },
      payload: {},
    });

    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().code).toBe('RUN_ALREADY_ACTIVE');

    release?.();
    expect((await inFlight).statusCode).toBe(200);
  });

  it('rate limits runs per hour with 429', async () => {
    const harness = await createTestApp({ maxRunsPerHour: 1 });
    app = harness.app;

    const first = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(429);
    expect(second.json().code).toBe('RATE_LIMITED');
    expect(second.json().message).not.toMatch(/supabase|n8n/i);
  });

  it.each([
    ['N8N_TIMEOUT', 504],
    ['N8N_UNAVAILABLE', 502],
  ])('surfaces %s safely and records the run as failed', async (code, status) => {
    const harness = await createTestApp({
      n8nHandler: async () => {
        throw new AppError(code as 'N8N_TIMEOUT');
      },
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });

    expect(response.statusCode).toBe(status);
    expect(response.json()).toMatchObject({ success: false, code });
    expect(harness.requests.rows[0]).toMatchObject({ status: 'failed', error_code: code });
  });

  it('rejects an unparseable n8n response', async () => {
    const harness = await createTestApp({
      n8nHandler: async () => ({ body: { nonsense: true }, statusCode: 200, durationMs: 1 }),
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });

    expect(response.statusCode).toBe(502);
    expect(response.json().code).toBe('N8N_INVALID_RESPONSE');
  });
});

describe('GET /api/auto-apply/requests/:requestId', () => {
  it('returns the run for its owner and hides it from other students', async () => {
    const harness = await createTestApp({
      students: [makeStudent(), makeStudent({ student_id: 'student-2', auth_user_id: 'auth-2' })],
      settings: new Map([
        ['student-1', makeSettings()],
        ['student-2', makeSettings()],
      ]),
      tokens: { 'token-1': 'auth-user-1', 'token-2': 'auth-2' },
    });
    app = harness.app;

    const started = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: {},
    });
    const requestId = started.json().request_id;

    const owner = await app.inject({
      method: 'GET',
      url: `/api/auto-apply/requests/${requestId}`,
      headers: AUTH,
    });
    expect(owner.statusCode).toBe(200);
    expect(owner.json()).toMatchObject({ request_id: requestId, status: 'completed' });

    const other = await app.inject({
      method: 'GET',
      url: `/api/auto-apply/requests/${requestId}`,
      headers: { authorization: 'Bearer token-2' },
    });
    expect(other.statusCode).toBe(404);
    expect(other.json().code).toBe('NOT_FOUND');
  });
});
