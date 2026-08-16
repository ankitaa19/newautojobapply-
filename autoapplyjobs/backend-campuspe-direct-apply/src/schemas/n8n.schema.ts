import { z } from 'zod';

import { EMPLOYMENT_TYPES, REMOTE_PREFERENCES } from '../config/constants';

/** Exact payload contract sent to the n8n Student Auto Apply webhook. */
export const n8nAutoApplyPayloadSchema = z.object({
  student_id: z.string().min(1),
  auto_apply: z.literal(true),
  match_threshold: z.number().int().min(0).max(100),
  max_applications: z.number().int().min(1).max(50),
  preferred_locations: z.array(z.string().min(1)),
  employment_types: z.array(z.enum(EMPLOYMENT_TYPES)),
  remote_preference: z.enum(REMOTE_PREFERENCES),
  minimum_salary: z.number().nonnegative().nullable(),
  request_id: z.string().uuid(),
});

export type N8nAutoApplyPayload = z.infer<typeof n8nAutoApplyPayloadSchema>;

export const n8nAutoApplyAcknowledgementSchema = z.object({
  accepted: z.literal(true),
  request_id: z.string().min(1),
});

export type N8nAutoApplyAcknowledgement = z.infer<typeof n8nAutoApplyAcknowledgementSchema>;

const nonNegativeInt = z.coerce.number().int().nonnegative().catch(0);

export const n8nApplicationResultSchema = z.object({
  application_key: z.string().min(1).optional(),
  job_dedupe_key: z.string().min(1).nullable().optional(),
  company_name: z.string().nullable().default(null),
  title: z.string().nullable().default(null),
  job_url: z.string().url().nullable().optional(),
  match_score: z.coerce.number().nullable().default(null),
  status: z.string().min(1),
  submitted: z.boolean().optional(),
  application_method: z.string().nullable().default(null),
  source_platform: z.string().nullable().default(null),
  external_application_id: z.string().nullable().default(null),
  failure_reason: z.string().nullable().default(null),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  submitted_at: z.string().nullable().optional(),
});

export const n8nAutoApplyResultSchema = z.object({
  success: z.boolean(),
  completed_with_errors: z.boolean().default(false),
  request_id: z.string().min(1),
  student_id: z.string().min(1),
  started_at: z.string().nullable().default(null),
  finished_at: z.string().nullable().default(null),
  failure_code: z.string().trim().min(1).max(120).nullable().optional(),
  jobs_checked: nonNegativeInt,
  eligible_jobs: nonNegativeInt,
  above_threshold: nonNegativeInt,
  queued: nonNegativeInt,
  attempted: nonNegativeInt,
  submitted: nonNegativeInt,
  manual_action_required: nonNegativeInt,
  needs_review: nonNegativeInt,
  failed: nonNegativeInt,
  already_applied: nonNegativeInt,
  applications: z.array(n8nApplicationResultSchema).default([]),
});

export const n8nAutoApplyResponseSchema = n8nAutoApplyResultSchema;

export type N8nAutoApplyResponse = z.infer<typeof n8nAutoApplyResultSchema>;
export type N8nApplicationResult = z.infer<typeof n8nApplicationResultSchema>;
