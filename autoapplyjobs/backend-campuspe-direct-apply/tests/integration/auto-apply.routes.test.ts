import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
import { AppError } from '../../src/utils/errors';
import { isUuid } from '../../src/utils/ids';
import {
  acceptedN8nAcknowledgement,
  createTestApp,
  FIXED_NOW,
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
const SIGNING_SECRET = '0123456789abcdef0123456789abcdef';

function signedCallback(requestId: string, payload: unknown, timestamp?: string) {
  const rawBody = JSON.stringify(payload);
  const ts = timestamp ?? String(Math.floor(FIXED_NOW.getTime() / 1000));
  return {
    method: 'POST' as const,
    url: '/internal/n8n/auto-apply/result',
    headers: {
      'content-type': 'application/json',
      [HEADER_TIMESTAMP]: ts,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_SIGNATURE]: createN8nSignature(SIGNING_SECRET, {
        timestamp: ts,
        requestId,
        rawBody,
      }),
    },
    payload: rawBody,
  };
}

function signedRequestState(requestId: string, studentId = 'student-1', timestamp?: string) {
  const payload = { request_id: requestId, student_id: studentId };
  const rawBody = JSON.stringify(payload);
  const ts = timestamp ?? String(Math.floor(FIXED_NOW.getTime() / 1000));
  return {
    method: 'POST' as const,
    url: '/internal/n8n/auto-apply/request-state',
    headers: {
      'content-type': 'application/json',
      [HEADER_TIMESTAMP]: ts,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_SIGNATURE]: createN8nSignature(SIGNING_SECRET, {
        timestamp: ts,
        requestId,
        rawBody,
      }),
    },
    payload: rawBody,
  };
}

async function startRun(headers: Record<string, string> = AUTH) {
  if (!app) throw new Error('test app not initialized');
  return app.inject({
    method: 'POST',
    url: '/api/auto-apply/start',
    headers,
    payload: {},
  });
}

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
    expect(allowed.statusCode).toBe(202);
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

    const response = await startRun();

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

    const response = await startRun();

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      success: false,
      code: 'AUTO_APPLY_PROFILE_INCOMPLETE',
    });
  });

  it('returns 202 quickly after a valid n8n acknowledgement', async () => {
    const harness = await createTestApp({
      n8nHandler: async (payload) => {
        const typed = payload as { request_id: string };
        return { body: acceptedN8nAcknowledgement(typed.request_id), statusCode: 202, durationMs: 4 };
      },
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: AUTH,
      payload: { match_threshold: 80, preferred_locations: ['Pune'] },
    });

    expect(response.statusCode).toBe(202);
    const body = response.json();
    expect(isUuid(body.request_id)).toBe(true);
    expect(body).toMatchObject({ success: true, status: 'queued' });
    expect(body.summary).toMatchObject({ jobs_checked: 0, submitted: 0 });
    expect(harness.requests.rows[0]).toMatchObject({ status: 'queued', summary: null });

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
  });

  it('rejects a malformed n8n acknowledgement and marks the request failed', async () => {
    const harness = await createTestApp({
      n8nHandler: async () => ({ body: { success: true }, statusCode: 200, durationMs: 1 }),
    });
    app = harness.app;

    const response = await startRun();

    expect(response.statusCode).toBe(502);
    expect(response.json().code).toBe('N8N_INVALID_RESPONSE');
    expect(harness.requests.rows[0]).toMatchObject({
      status: 'failed',
      error_code: 'N8N_INVALID_RESPONSE',
    });
  });

  it('replays the same run for a repeated Idempotency-Key without triggering n8n twice', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const headers = { ...AUTH, 'idempotency-key': 'click-1' };
    const first = await startRun(headers);
    const second = await startRun(headers);

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    expect(second.json().request_id).toBe(first.json().request_id);
    expect(second.json().idempotent_replay).toBe(true);
    expect(harness.n8nClient.calls).toHaveLength(1);
    expect(harness.requests.rows).toHaveLength(1);
  });

  it('rejects a concurrent run for the same student', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const first = await startRun({ ...AUTH, 'idempotency-key': 'run-a' });
    const blocked = await startRun({ ...AUTH, 'idempotency-key': 'run-b' });

    expect(first.statusCode).toBe(202);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().code).toBe('RUN_ALREADY_ACTIVE');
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

    const response = await startRun();

    expect(response.statusCode).toBe(status);
    expect(response.json()).toMatchObject({ success: false, code });
    expect(harness.requests.rows[0]).toMatchObject({ status: 'failed', error_code: code });
  });
});

describe('POST /internal/n8n/auto-apply/result', () => {
  it('accepts a signed callback and completes the request', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    const response = await app.inject(
      signedCallback(requestId, successfulN8nResponse(requestId, 'student-1')),
    );

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      success: true,
      request_id: requestId,
      status: 'completed',
    });
    expect(harness.requests.rows[0]).toMatchObject({
      status: 'completed',
      summary: { jobs_checked: 200, submitted: 7, failed: 1 },
    });
  });

  it('maps completed_with_errors to partial_success and success=false to failed', async () => {
    const harness = await createTestApp({
      students: [makeStudent(), makeStudent({ student_id: 'student-2', auth_user_id: 'auth-2' })],
      settings: new Map([
        ['student-1', makeSettings()],
        ['student-2', makeSettings()],
      ]),
      tokens: { 'token-1': 'auth-user-1', 'token-2': 'auth-2' },
    });
    app = harness.app;

    const partialStart = await startRun({ ...AUTH, 'idempotency-key': 'partial' });
    const partialId = partialStart.json().request_id;
    const partial = await app.inject(
      signedCallback(partialId, {
        ...(successfulN8nResponse(partialId, 'student-1') as object),
        completed_with_errors: true,
      }),
    );
    expect(partial.json().status).toBe('partial_success');

    const failedStart = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/start',
      headers: { authorization: 'Bearer token-2', 'idempotency-key': 'failed' },
      payload: {},
    });
    const failedId = failedStart.json().request_id;
    const failed = await app.inject(
      signedCallback(failedId, {
        ...(successfulN8nResponse(failedId, 'student-2') as object),
        success: false,
        failure_code: 'UPSTREAM_FAILED',
      }),
    );
    expect(failed.json().status).toBe('failed');
  });

  it('rejects invalid signature, stale timestamp and request_id mismatch', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    const payload = successfulN8nResponse(requestId, 'student-1');

    const badSignature = signedCallback(requestId, payload);
    badSignature.headers[HEADER_SIGNATURE] = 'bad';
    expect((await app.inject(badSignature)).statusCode).toBe(401);

    const stale = signedCallback(requestId, payload, '1');
    expect((await app.inject(stale)).statusCode).toBe(401);

    const mismatch = signedCallback(requestId, {
      ...(payload as object),
      request_id: 'other-request',
    });
    expect((await app.inject(mismatch)).statusCode).toBe(400);
  });

  it('rejects student_id mismatch and missing requests', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    const mismatch = await app.inject(
      signedCallback(requestId, successfulN8nResponse(requestId, 'student-2')),
    );
    expect(mismatch.statusCode).toBe(403);

    const missing = await app.inject(
      signedCallback(
        '11111111-1111-4111-8111-111111111111',
        successfulN8nResponse('11111111-1111-4111-8111-111111111111', 'student-1'),
      ),
    );
    expect(missing.statusCode).toBe(404);
  });

  it('allows duplicate identical callbacks but rejects conflicting terminal callbacks', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    const payload = successfulN8nResponse(requestId, 'student-1');

    const first = await app.inject(signedCallback(requestId, payload));
    const replay = await app.inject(signedCallback(requestId, payload));
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().idempotent_replay).toBe(true);

    const conflicting = await app.inject(
      signedCallback(requestId, {
        ...(payload as object),
        submitted: 8,
      }),
    );
    expect(conflicting.statusCode).toBe(400);
  });

  it('also accepts the compatibility callback path without 404', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    const callback = signedCallback(requestId, successfulN8nResponse(requestId, 'student-1'));
    callback.url = '/internal/n8n/auto-apply/callback';

    const response = await app.inject(callback);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ request_id: requestId, status: 'completed' });
    expect(harness.requests.rows[0]!.status).toBe('completed');
  });

  it('does not resurrect a cancelled request when a delayed callback arrives', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    const cancelled = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: AUTH,
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().status).toBe('cancelled');

    const callback = await app.inject(
      signedCallback(requestId, successfulN8nResponse(requestId, 'student-1')),
    );

    expect(callback.statusCode).toBe(200);
    expect(callback.json()).toMatchObject({
      request_id: requestId,
      status: 'cancelled',
      idempotent_replay: true,
    });
    expect(harness.requests.rows[0]).toMatchObject({
      status: 'cancelled',
      summary: null,
    });
  });
});

describe('POST /api/auto-apply/requests/:requestId/cancel', () => {
  it('cancels a queued request', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    const response = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: AUTH,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      success: true,
      request_id: requestId,
      status: 'cancelled',
      message: 'Auto Apply stopped.',
    });
    expect(response.json().finished_at).toBe('2026-01-01T10:00:00.000Z');
    expect(harness.requests.rows[0]!.status).toBe('cancelled');
  });

  it('cancels a running request', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    harness.requests.rows[0]!.status = 'running';

    const response = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: AUTH,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe('cancelled');
  });

  it('is idempotent for an already-cancelled request', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: AUTH,
    });
    const second = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: AUTH,
    });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({
      status: 'cancelled',
      message: 'Auto Apply already stopped.',
    });
    expect(harness.requests.rows[0]!.status).toBe('cancelled');
  });

  it('does not overwrite completed or failed terminal requests', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const completedStart = await startRun({ ...AUTH, 'idempotency-key': 'done' });
    const completedId = completedStart.json().request_id;
    await app.inject(signedCallback(completedId, successfulN8nResponse(completedId, 'student-1')));

    const completedCancel = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${completedId}/cancel`,
      headers: AUTH,
    });
    expect(completedCancel.statusCode).toBe(200);
    expect(completedCancel.json()).toMatchObject({
      status: 'completed',
      message: 'Auto Apply already finished.',
    });

    const failedStart = await startRun({ ...AUTH, 'idempotency-key': 'fail' });
    const failedId = failedStart.json().request_id;
    await app.inject(
      signedCallback(failedId, {
        ...(successfulN8nResponse(failedId, 'student-1') as object),
        success: false,
      }),
    );
    const failedCancel = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${failedId}/cancel`,
      headers: AUTH,
    });
    expect(failedCancel.statusCode).toBe(200);
    expect(failedCancel.json()).toMatchObject({
      status: 'failed',
      message: 'Auto Apply already failed.',
    });
  });

  it('hides requests from another student and returns 404 for unknown requests', async () => {
    const harness = await createTestApp({
      students: [makeStudent(), makeStudent({ student_id: 'student-2', auth_user_id: 'auth-2' })],
      settings: new Map([
        ['student-1', makeSettings()],
        ['student-2', makeSettings()],
      ]),
      tokens: { 'token-1': 'auth-user-1', 'token-2': 'auth-2' },
    });
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    const other = await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: { authorization: 'Bearer token-2' },
    });
    expect(other.statusCode).toBe(404);

    const missing = await app.inject({
      method: 'POST',
      url: '/api/auto-apply/requests/11111111-1111-4111-8111-111111111111/cancel',
      headers: AUTH,
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('POST /internal/n8n/auto-apply/request-state', () => {
  it('marks a queued request running and returns active state', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;

    const response = await app.inject(signedRequestState(requestId));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      success: true,
      request_id: requestId,
      student_id: 'student-1',
      status: 'running',
      active: true,
      terminal: false,
      cancelled: false,
    });
    expect(harness.requests.rows[0]!.status).toBe('running');
  });

  it('returns cancelled state for n8n without starting another attempt', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    await app.inject({
      method: 'POST',
      url: `/api/auto-apply/requests/${requestId}/cancel`,
      headers: AUTH,
    });

    const response = await app.inject(signedRequestState(requestId));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'cancelled',
      active: false,
      terminal: true,
      cancelled: true,
    });
  });

  it('rejects bad HMAC for request-state checks', async () => {
    const harness = await createTestApp();
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    const request = signedRequestState(requestId);
    request.headers[HEADER_SIGNATURE] = 'bad';

    const response = await app.inject(request);

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('N8N_CALLBACK_REJECTED');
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

    const started = await startRun();
    const requestId = started.json().request_id;

    const owner = await app.inject({
      method: 'GET',
      url: `/api/auto-apply/requests/${requestId}`,
      headers: AUTH,
    });
    expect(owner.statusCode).toBe(200);
    expect(owner.json()).toMatchObject({ request_id: requestId, status: 'queued' });

    const other = await app.inject({
      method: 'GET',
      url: `/api/auto-apply/requests/${requestId}`,
      headers: { authorization: 'Bearer token-2' },
    });
    expect(other.statusCode).toBe(404);
    expect(other.json().code).toBe('NOT_FOUND');
  });

  it('returns cancelled state and marks stale active requests failed', async () => {
    const harness = await createTestApp({ staleTimeoutMs: 60_000 });
    app = harness.app;
    const started = await startRun();
    const requestId = started.json().request_id;
    harness.requests.rows[0]!.started_at = '2026-01-01T09:58:00.000Z';

    const stale = await app.inject({
      method: 'GET',
      url: `/api/auto-apply/requests/${requestId}`,
      headers: AUTH,
    });

    expect(stale.statusCode).toBe(200);
    expect(stale.json()).toMatchObject({
      request_id: requestId,
      status: 'failed',
      finished_at: '2026-01-01T10:00:00.000Z',
      summary: { jobs_checked: 0, submitted: 0 },
    });
    expect(harness.requests.rows[0]).toMatchObject({
      status: 'failed',
      error_code: 'AUTO_APPLY_STALE_TIMEOUT',
    });

    const second = await startRun({ ...AUTH, 'idempotency-key': 'after-stale' });
    expect(second.statusCode).toBe(202);
  });
});
