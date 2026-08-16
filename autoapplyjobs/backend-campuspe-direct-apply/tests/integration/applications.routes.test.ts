import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import type { ApplicationRecord } from '../../src/types/application.types';
import { createTestApp, makeSettings, makeStudent } from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function makeApplication(overrides: Partial<ApplicationRecord>): ApplicationRecord {
  return {
    application_key: 'app-1',
    student_id: 'student-1',
    request_id: null,
    job_dedupe_key: 'job-1',
    company_name: 'Stripe',
    title: 'Frontend Engineer',
    job_url: 'https://jobs.example.com/stripe/frontend',
    match_score: 88,
    status: 'submitted',
    submitted: true,
    application_method: 'campuspe_direct',
    source_platform: 'Greenhouse',
    external_application_id: null,
    failure_reason: null,
    created_at: '2026-01-01T09:00:00.000Z',
    updated_at: '2026-01-01T09:00:00.000Z',
    submitted_at: '2026-01-01T09:00:00.000Z',
    ...overrides,
  };
}

const harnessOptions = {
  students: [makeStudent(), makeStudent({ student_id: 'student-2', auth_user_id: 'auth-2' })],
  settings: new Map([
    ['student-1', makeSettings()],
    ['student-2', makeSettings()],
  ]),
  tokens: { 'token-1': 'auth-user-1', 'token-2': 'auth-2' },
  applications: [
    makeApplication({}),
    makeApplication({
      application_key: 'app-2',
      status: 'needs_review',
      submitted: false,
      submitted_at: null,
      company_name: 'Zerodha',
    }),
    makeApplication({
      application_key: 'app-3',
      student_id: 'student-2',
      company_name: 'Razorpay',
    }),
  ],
};

describe('GET /api/applications', () => {
  it('requires authentication', async () => {
    const harness = await createTestApp(harnessOptions);
    app = harness.app;

    expect((await app.inject({ method: 'GET', url: '/api/applications' })).statusCode).toBe(401);
  });

  it('only returns applications owned by the authenticated student', async () => {
    const harness = await createTestApp(harnessOptions);
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/applications',
      headers: { authorization: 'Bearer token-1' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.applications.map((a: ApplicationRecord) => a.application_key)).toEqual([
      'app-1',
      'app-2',
    ]);
    expect(body.pagination).toEqual({ page: 1, limit: 20, total: 2 });
  });

  it('applies status and pagination filters', async () => {
    const harness = await createTestApp(harnessOptions);
    app = harness.app;

    const filtered = await app.inject({
      method: 'GET',
      url: '/api/applications?status=needs_review&page=1&limit=1',
      headers: { authorization: 'Bearer token-1' },
    });

    expect(filtered.json().applications).toHaveLength(1);
    expect(filtered.json().applications[0].application_key).toBe('app-2');
  });

  it('rejects an invalid query parameter', async () => {
    const harness = await createTestApp(harnessOptions);
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/applications?limit=1000',
      headers: { authorization: 'Bearer token-1' },
    });

    expect(response.statusCode).toBe(400);
  });
});

describe('GET /api/applications/:id', () => {
  it('returns an owned application and 404s for another student"s application', async () => {
    const harness = await createTestApp(harnessOptions);
    app = harness.app;

    const owned = await app.inject({
      method: 'GET',
      url: '/api/applications/app-1',
      headers: { authorization: 'Bearer token-1' },
    });
    expect(owned.statusCode).toBe(200);
    expect(owned.json().application.application_key).toBe('app-1');

    const foreign = await app.inject({
      method: 'GET',
      url: '/api/applications/app-3',
      headers: { authorization: 'Bearer token-1' },
    });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.json().code).toBe('NOT_FOUND');
  });
});
