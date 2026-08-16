import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { createTestApp, makeSettings, makeStudent } from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const AUTH = { authorization: 'Bearer token-1' };

describe('Auto Apply settings API', () => {
  it('requires authentication', async () => {
    const harness = await createTestApp();
    app = harness.app;

    expect(
      (await app.inject({ method: 'GET', url: '/api/auto-apply/settings' })).statusCode,
    ).toBe(401);
  });

  it('returns the stored settings for the authenticated student', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/auto-apply/settings',
      headers: AUTH,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().settings).toMatchObject({ enabled: true, match_threshold: 75 });
  });

  it('persists an update and reads it back', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const updated = makeSettings({ match_threshold: 60, remote_preference: 'remote' });
    const put = await app.inject({
      method: 'PUT',
      url: '/api/auto-apply/settings',
      headers: AUTH,
      payload: updated,
    });
    expect(put.statusCode).toBe(200);

    const get = await app.inject({
      method: 'GET',
      url: '/api/auto-apply/settings',
      headers: AUTH,
    });
    expect(get.json().settings).toMatchObject({
      match_threshold: 60,
      remote_preference: 'remote',
    });
  });

  it('rejects invalid settings and an injected student_id', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const invalid = await app.inject({
      method: 'PUT',
      url: '/api/auto-apply/settings',
      headers: AUTH,
      payload: makeSettings({ max_applications: 500 }),
    });
    expect(invalid.statusCode).toBe(400);

    const spoofed = await app.inject({
      method: 'PUT',
      url: '/api/auto-apply/settings',
      headers: AUTH,
      payload: { ...makeSettings(), student_id: 'student-2' },
    });
    expect(spoofed.statusCode).toBe(400);
  });

  it('does not enable Auto Apply for a student whose account flag is off', async () => {
    const harness = await createTestApp({
      students: [makeStudent({ auto_apply_enabled: false })],
    });
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/auto-apply/settings',
      headers: AUTH,
    });

    expect(response.json().settings.enabled).toBe(false);
  });
});

describe('health endpoints', () => {
  it('reports liveness and readiness without authentication', async () => {
    const harness = await createTestApp();
    app = harness.app;

    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ status: 'ok' });
    expect((await app.inject({ method: 'GET', url: '/ready' })).json()).toEqual({
      status: 'ready',
    });
  });

  it('returns a safe 404 for unknown routes', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/does-not-exist' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      success: false,
      code: 'NOT_FOUND',
      message: 'Resource not found.',
    });
  });
});
