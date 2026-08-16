import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import type { JobDetail } from '../../src/types/job.types';
import { createTestApp } from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const AUTH = { authorization: 'Bearer token-1' };

function makeJob(overrides: Partial<JobDetail> = {}): JobDetail {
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

const jobs = [
  makeJob({ id: 1 }),
  makeJob({
    id: 2,
    dedupe_key: 'job-key-2',
    company_name: 'Zerodha',
    title: 'Backend Intern',
    description: 'Work on APIs and data services.',
    city: 'Mumbai',
    state: 'Maharashtra',
    remote_status: 'hybrid',
    employment_type: 'internship',
    role_category: 'backend',
    posted_at: '2026-01-02T09:00:00.000Z',
    salary_min: 30_000,
    salary_max: 60_000,
    experience_min: 0,
    quality_score: 82,
  }),
  makeJob({
    id: 3,
    dedupe_key: 'job-key-3',
    company_name: 'OldCo',
    title: 'Expired Role',
    expires_at: '2025-12-01T09:00:00.000Z',
  }),
  makeJob({
    id: 4,
    dedupe_key: 'job-key-4',
    company_name: 'InactiveCo',
    title: 'Inactive Role',
    is_active: false,
  }),
];

describe('GET /api/jobs', () => {
  it('requires authentication', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/jobs' });

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('AUTH_REQUIRED');
  });

  it('returns active non-expired jobs by default and never calls n8n', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/jobs', headers: AUTH });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.jobs.map((job: JobDetail) => job.id)).toEqual([2, 1]);
    expect(body.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    });
    expect(harness.n8nClient.calls).toHaveLength(0);
  });

  it('paginates with reliable totals', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/jobs?page=1&limit=1',
      headers: AUTH,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().jobs).toHaveLength(1);
    expect(response.json().pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      total_pages: 2,
      has_next: true,
      has_previous: false,
    });
  });

  it('rejects invalid query values with INVALID_JOB_QUERY', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/jobs?limit=101',
      headers: AUTH,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('INVALID_JOB_QUERY');
  });

  it('supports search and useful filters', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/jobs?search=react&city=Bengaluru&remote_status=remote&employment_type=full_time&role_category=frontend&skills=react,typescript',
      headers: AUTH,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().jobs.map((job: JobDetail) => job.id)).toEqual([1]);
  });

  it('sorts by newest by default', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/jobs?sort=newest', headers: AUTH });

    expect(response.statusCode).toBe(200);
    expect(response.json().jobs.map((job: JobDetail) => job.id)).toEqual([2, 1]);
  });

  it('preserves unknown salary and blocker values and excludes unsafe list fields', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({
      method: 'GET',
      url: '/api/jobs?search=frontend',
      headers: AUTH,
    });

    const job = response.json().jobs[0];
    expect(job.salary_min).toBeNull();
    expect(job.salary_max).toBeNull();
    expect(job).not.toHaveProperty('raw_payload');
    expect(job).not.toHaveProperty('description');
    expect(job).not.toHaveProperty('responsibilities');
    expect(job.description_excerpt).toContain('Build frontend systems');
  });

  it('normalizes repository failures safely', async () => {
    const harness = await createTestApp({ jobs, failJobs: 'list' });
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/jobs', headers: AUTH });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({
      success: false,
      code: 'DATABASE_ERROR',
      message: 'Something went wrong. Please try again.',
    });
  });
});

describe('GET /api/jobs/:id', () => {
  it('returns full safe job detail', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/jobs/1', headers: AUTH });

    expect(response.statusCode).toBe(200);
    const job = response.json().job;
    expect(job.id).toBe(1);
    expect(job.description).toContain('Build frontend systems');
    expect(job.requires_login).toBeNull();
    expect(job.requires_mfa).toBeNull();
    expect(job.has_captcha).toBeNull();
    expect(job.has_assessment).toBeNull();
    expect(job).not.toHaveProperty('raw_payload');
  });

  it('does not expose inactive or expired jobs', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const expired = await app.inject({ method: 'GET', url: '/api/jobs/3', headers: AUTH });
    const inactive = await app.inject({ method: 'GET', url: '/api/jobs/4', headers: AUTH });

    expect(expired.statusCode).toBe(410);
    expect(expired.json().code).toBe('JOB_NO_LONGER_AVAILABLE');
    expect(inactive.statusCode).toBe(410);
    expect(inactive.json().code).toBe('JOB_NO_LONGER_AVAILABLE');
  });

  it('returns JOB_NOT_FOUND for missing jobs', async () => {
    const harness = await createTestApp({ jobs });
    app = harness.app;

    const response = await app.inject({ method: 'GET', url: '/api/jobs/999', headers: AUTH });

    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe('JOB_NOT_FOUND');
  });
});
