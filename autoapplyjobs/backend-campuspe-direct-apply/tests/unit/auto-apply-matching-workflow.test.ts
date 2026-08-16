import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const workflowPath = resolve(
  __dirname,
  '../../../n8n/workflows/Campuspe-Student Auto Apply.json',
);

interface WorkflowNode {
  name: string;
  parameters: { jsCode?: string };
}

interface MatchResult {
  scored: Array<{
    title: string;
    match_score: number;
    selected_apply_method: string;
    apply_supported?: boolean;
  }>;
  counts: Record<string, number>;
  top_scoring_debug: Array<{
    title: string;
    match_score: number;
    threshold_pass: boolean;
    eligibility_pass: boolean;
    rejection_reason: string | null;
    role_score: number;
    skill_score: number;
    experience_score: number;
    employment_type_score: number;
    location_score: number;
    education_score: number;
    matched_skills: string[];
    missing_or_weak_signals: string[];
    selected_apply_method: string;
  }>;
}

function matchingCode(): string {
  const workflow = JSON.parse(readFileSync(workflowPath, 'utf8')) as { nodes: WorkflowNode[] };
  const node = workflow.nodes.find((candidate) => candidate.name === 'Build Auto Apply Queue (Placeholder)');
  if (!node?.parameters.jsCode) throw new Error('missing matching node code');
  return node.parameters.jsCode;
}

function baseJob(overrides: Record<string, unknown>) {
  return {
    id: overrides.id ?? overrides.dedupe_key ?? 'job-1',
    dedupe_key: overrides.dedupe_key ?? overrides.id ?? 'job-1',
    company_name: overrides.company_name ?? 'Example Co',
    title: 'Frontend Developer',
    description: 'Build JavaScript and React user interfaces.',
    requirements: null,
    skills: ['JavaScript', 'React', 'HTML', 'CSS'],
    education: [],
    experience_min: 0,
    experience_max: 1,
    salary_min: null,
    salary_max: null,
    location: 'Bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    remote_status: 'onsite',
    employment_type: 'full_time',
    category: 'software',
    department: 'engineering',
    campuspe_direct: false,
    apply_supported: true,
    requires_login: false,
    requires_mfa: false,
    has_captcha: false,
    has_assessment: false,
    screening_questions: [],
    job_url: 'https://jobs.example.com/1',
    source_platform: 'Greenhouse',
    source_job_id: overrides.id ?? 'source-1',
    is_active: true,
    expires_at: null,
    ...overrides,
  };
}

function runMatching(jobs: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}): MatchResult {
  const code = matchingCode();
  const input = {
    first: () => ({
      json: {
        student_id: 'TEST_STUDENT_001',
        match_threshold: 75,
        max_applications: 7,
        preferred_locations: ['Bengaluru', 'Remote'],
        employment_types: ['full_time', 'internship'],
        remote_preference: 'any',
        student: {
          student_id: 'TEST_STUDENT_001',
          preferred_roles: ['software engineer', 'frontend developer', 'full stack developer'],
          skills: ['javascript', 'react', 'node.js', 'sql', 'html', 'css', 'git', 'rest api', 'postgresql'],
          education: ['B.Tech'],
          experience_years: 0,
          graduation_year: 2026,
          preferred_job_types: ['full_time', 'internship'],
          preferred_locations: ['Bengaluru', 'Remote'],
        },
        jobs,
        jobs_checked: jobs.length,
        ...extra,
      },
    }),
  };
  const fn = new Function('$input', code) as (arg: typeof input) => Array<{ json: MatchResult }>;
  return fn(input)[0]!.json;
}

function debugFor(result: MatchResult, title: string) {
  const debug = result.top_scoring_debug.find((entry) => entry.title === title);
  if (!debug) throw new Error(`missing debug for ${title}`);
  return debug;
}

describe('n8n Auto Apply matching pipeline', () => {
  it('scores a strong fresher frontend role above threshold', () => {
    const result = runMatching([baseJob({ id: 'frontend-1', title: 'Frontend Developer' })]);

    expect(result.scored).toHaveLength(1);
    expect(result.scored[0]!.match_score).toBeGreaterThanOrEqual(75);
    expect(result.counts).toMatchObject({
      role_prefilter_pass: 1,
      experience_pass: 1,
      employment_type_pass: 1,
      location_pass: 1,
      skill_prefilter_pass: 1,
      detailed_scored: 1,
      above_threshold: 1,
      queued: 1,
    });
    expect(debugFor(result, 'Frontend Developer')).toMatchObject({
      eligibility_pass: true,
      threshold_pass: true,
      selected_apply_method: 'supported_ats',
    });
  });

  it('scores a strong remote junior full-stack role above threshold', () => {
    const result = runMatching([
      baseJob({
        id: 'fullstack-1',
        title: 'Junior Full Stack Engineer',
        skills: ['React', 'Node.js', 'PostgreSQL'],
        description: 'Build product features with React, Node.js and PostgreSQL.',
        experience_min: 1,
        remote_status: 'remote',
        location: null,
        city: null,
      }),
    ]);

    expect(result.scored).toHaveLength(1);
    expect(result.scored[0]!.match_score).toBeGreaterThanOrEqual(75);
    expect(debugFor(result, 'Junior Full Stack Engineer').matched_skills).toEqual(
      expect.arrayContaining(['react', 'node', 'postgresql']),
    );
  });

  it('allows a fresher role with zero required experience', () => {
    const result = runMatching([
      baseJob({
        id: 'fresher-0',
        title: 'Frontend Developer',
        experience_min: 0,
      }),
    ]);

    expect(result.scored).toHaveLength(1);
    expect(debugFor(result, 'Frontend Developer')).toMatchObject({
      eligibility_pass: true,
      threshold_pass: true,
      rejection_reason: null,
    });
  });

  it('allows a junior or new-grad role with one year required experience', () => {
    const result = runMatching([
      baseJob({
        id: 'junior-1',
        title: 'Junior Frontend Developer',
        description: 'New grad candidates welcome to build React interfaces.',
        experience_min: 1,
      }),
    ]);

    expect(result.scored).toHaveLength(1);
    expect(debugFor(result, 'Junior Frontend Developer')).toMatchObject({
      eligibility_pass: true,
      threshold_pass: true,
      rejection_reason: null,
    });
  });

  it('rejects a hard two-year requirement for a zero-year fresher', () => {
    const result = runMatching([
      baseJob({
        id: 'two-years-1',
        title: 'Software Developer',
        description: 'Build React and Node.js services. 2+ years required.',
        skills: ['React', 'Node.js', 'PostgreSQL'],
        experience_min: 2,
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Software Developer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'experience_mismatch',
    });
  });

  it('rejects a string hard two-year requirement for a zero-year fresher', () => {
    const result = runMatching([
      baseJob({
        id: 'two-years-string-1',
        title: 'Customer Support Developer (Databases)',
        description: 'Support customers using databases. Familiarity with React is a plus.',
        requirements: '2+ years required.',
        skills: ['React', 'Node.js', 'PostgreSQL'],
        experience_min: '2+ years required',
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Customer Support Developer (Databases)')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'experience_mismatch',
      experience_score: 0,
    });
  });

  it('allows an entry-level two-year requirement only when the experience wording is soft', () => {
    const result = runMatching([
      baseJob({
        id: 'new-grad-soft-two-years-1',
        title: 'New Grad Frontend Developer',
        description: 'New grad candidates welcome. 2 years of React experience preferred.',
        skills: ['React', 'JavaScript', 'HTML', 'CSS'],
        experience_min: 2,
      }),
    ]);

    expect(result.scored).toHaveLength(1);
    expect(debugFor(result, 'New Grad Frontend Developer')).toMatchObject({
      eligibility_pass: true,
      threshold_pass: true,
      rejection_reason: null,
    });
  });

  it('rejects a junior two-year requirement when hard wording is present despite other soft terms', () => {
    const result = runMatching([
      baseJob({
        id: 'junior-hard-two-years-soft-other-1',
        title: 'Junior Frontend Developer',
        description: 'Build React applications. 2+ years required. Familiarity with GraphQL is a plus.',
        requirements: '2+ years required.',
        skills: ['React', 'JavaScript', 'HTML', 'CSS'],
        experience_min: 2,
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Junior Frontend Developer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'experience_mismatch',
      experience_score: 0,
    });
  });

  it('rejects a five-year requirement for a zero-year fresher', () => {
    const result = runMatching([
      baseJob({
        id: 'five-years-1',
        title: 'Software Engineer',
        description: 'Build React and Node.js applications.',
        skills: ['React', 'Node.js', 'PostgreSQL'],
        experience_min: 5,
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Software Engineer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'experience_mismatch',
    });
  });

  it('rejects a junior title when three years are explicitly required', () => {
    const result = runMatching([
      baseJob({
        id: 'junior-three-years-1',
        title: 'Junior Frontend Developer',
        description: 'Build React applications. 3+ years required.',
        skills: ['React', 'JavaScript', 'HTML', 'CSS'],
        experience_min: 3,
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Junior Frontend Developer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'experience_mismatch',
    });
  });

  it('allows an internship with unknown minimum experience', () => {
    const result = runMatching([
      baseJob({
        id: 'internship-1',
        title: 'Frontend Developer Internship',
        description: 'Internship for fresher candidates building JavaScript and React UI.',
        employment_type: 'internship',
        experience_min: null,
      }),
    ]);

    expect(result.scored).toHaveLength(1);
    expect(debugFor(result, 'Frontend Developer Internship')).toMatchObject({
      eligibility_pass: true,
      threshold_pass: true,
      rejection_reason: null,
    });
  });

  it('rejects a senior unrelated role before detailed scoring', () => {
    const result = runMatching([
      baseJob({
        id: 'account-1',
        title: 'Senior Account Manager',
        description: 'Own enterprise account growth and sales pipeline.',
        skills: ['Sales', 'Account Management'],
        experience_min: 8,
        category: 'sales',
        department: 'sales',
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(result.counts.detailed_scored).toBe(0);
    expect(debugFor(result, 'Senior Account Manager')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'role_unrelated',
    });
  });

  it('rejects a senior technical role for a fresher despite skill overlap', () => {
    const result = runMatching([
      baseJob({
        id: 'staff-1',
        title: 'Staff Software Engineer',
        description: 'Lead React and Node.js architecture.',
        skills: ['React', 'Node.js', 'PostgreSQL'],
        experience_min: 7,
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Staff Software Engineer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'seniority_mismatch',
    });
  });

  it('rejects senior, staff, lead, and manager technical titles for a fresher', () => {
    const result = runMatching([
      baseJob({ id: 'senior-1', title: 'Senior Software Engineer', experience_min: null }),
      baseJob({ id: 'staff-2', title: 'Staff Frontend Engineer', experience_min: null }),
      baseJob({ id: 'lead-1', title: 'Lead Full Stack Developer', experience_min: null }),
      baseJob({ id: 'manager-1', title: 'Engineering Manager', experience_min: null }),
    ]);

    expect(result.scored).toHaveLength(0);
    for (const title of [
      'Senior Software Engineer',
      'Staff Frontend Engineer',
      'Lead Full Stack Developer',
      'Engineering Manager',
    ]) {
      expect(debugFor(result, title)).toMatchObject({
        eligibility_pass: false,
        rejection_reason: 'seniority_mismatch',
      });
    }
  });

  it('rejects a senior title even when the description mentions junior developers', () => {
    const result = runMatching([
      baseJob({
        id: 'senior-mentor-1',
        title: 'Senior Software Engineer',
        description: 'Build React and Node.js services while mentoring junior developers.',
        skills: ['React', 'Node.js', 'PostgreSQL'],
        experience_min: null,
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Senior Software Engineer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'seniority_mismatch',
    });
  });

  it('rejects a marketing role even when JavaScript appears in the description', () => {
    const result = runMatching([
      baseJob({
        id: 'marketing-1',
        title: 'Head of Content Marketing',
        description: 'Write content about JavaScript developer tools.',
        skills: ['Content', 'SEO'],
        experience_min: 0,
        category: 'marketing',
        department: 'marketing',
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Head of Content Marketing')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'role_unrelated',
    });
  });

  it('rejects non-engineering roles when technical words appear only in the description', () => {
    const result = runMatching([
      baseJob({
        id: 'marketing-manager-1',
        title: 'Marketing Manager',
        description: 'Partner with JavaScript and React teams on launch messaging.',
        skills: ['Marketing', 'Campaigns'],
        category: 'marketing',
        department: 'marketing',
      }),
      baseJob({
        id: 'account-manager-1',
        title: 'Account Manager',
        description: 'Coordinate with software engineering and product teams for customer updates.',
        skills: ['Account Management', 'Customer Success'],
        category: 'sales',
        department: 'sales',
      }),
      baseJob({
        id: 'fund-controller-1',
        title: 'Fund Controller',
        description: 'Review reports from technical teams using JavaScript dashboards.',
        skills: ['Accounting', 'Finance'],
        category: 'finance',
        department: 'finance',
      }),
      baseJob({
        id: 'director-logistics-1',
        title: 'Director of Logistics',
        description: 'Work with engineering teams on warehouse React tooling.',
        skills: ['Logistics', 'Operations'],
        category: 'operations',
        department: 'logistics',
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    for (const title of ['Marketing Manager', 'Account Manager', 'Fund Controller', 'Director of Logistics']) {
      expect(debugFor(result, title)).toMatchObject({
        eligibility_pass: false,
        rejection_reason: 'role_unrelated',
      });
    }
    expect(result.counts.detailed_scored).toBe(0);
  });

  it('rejects onsite US-only frontend roles for a Bengaluru or remote preference', () => {
    const result = runMatching([
      baseJob({
        id: 'us-frontend-1',
        title: 'Frontend Developer',
        location: 'San Francisco, CA, United States',
        city: 'San Francisco',
        state: 'California',
        country: 'United States',
        remote_status: 'onsite',
      }),
    ]);

    expect(result.scored).toHaveLength(0);
    expect(debugFor(result, 'Frontend Developer')).toMatchObject({
      eligibility_pass: false,
      rejection_reason: 'onsite_location_mismatch',
    });
  });

  it('keeps match quality separate from apply_supported capability', () => {
    const result = runMatching([
      baseJob({
        id: 'browser-1',
        title: 'Software Developer',
        apply_supported: false,
        campuspe_direct: false,
        job_url: 'https://jobs.example.com/browser-only',
      }),
    ]);

    expect(result.scored).toHaveLength(1);
    expect(result.scored[0]).toMatchObject({
      apply_supported: false,
      selected_apply_method: 'browser_auto_submit',
    });
    expect(result.scored[0]!.match_score).toBeGreaterThanOrEqual(75);
  });
});
