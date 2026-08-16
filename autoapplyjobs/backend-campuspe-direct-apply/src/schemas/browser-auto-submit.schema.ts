import { z } from 'zod';

import type { JsonValue } from '../types/job.types';

const nullableString = z.string().trim().min(1).nullable().optional();

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.string(),
    z.array(jsonValueSchema),
    z.record(jsonValueSchema),
  ]),
);

const answerValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.null(),
]);

export const browserAutoSubmitRequestSchema = z.object({
  type: z.literal('browser_auto_submit'),
  application_key: z.string().trim().min(1),
  request_id: z.string().trim().min(1),
  student_id: z.string().trim().min(1),
  job_dedupe_key: z.string().trim().min(1),
  job: z.object({
    title: nullableString,
    company_name: nullableString,
    job_url: nullableString,
    source_platform: nullableString,
    match_score: z.coerce.number().nullable().optional(),
    screening_questions: jsonValueSchema.optional(),
  }),
  student: z
    .object({
      full_name: nullableString,
      email: nullableString,
      whatsapp_number: nullableString,
      phone: nullableString,
      resume_url: nullableString,
      linkedin_url: nullableString,
      github_url: nullableString,
      portfolio_url: nullableString,
      location: nullableString,
      country: nullableString,
      address: nullableString,
      university: nullableString,
      degree: nullableString,
      graduation_year: z.coerce.number().int().nullable().optional(),
      experience: nullableString,
    })
    .optional(),
  resume_url: nullableString,
  answer_bank: z.record(answerValueSchema).default({}),
  instructions: z
    .object({
      submit: z.boolean().optional(),
      detect_confirmation: z.boolean().optional(),
      fill_from_answer_bank_only: z.boolean().optional(),
      never_bypass: z.array(z.string()).optional(),
    })
    .optional(),
  policy: z
    .object({
      bypass_captcha: z.boolean().optional(),
      bypass_login: z.boolean().optional(),
      bypass_mfa: z.boolean().optional(),
      bypass_assessment: z.boolean().optional(),
    })
    .optional(),
});

export type BrowserAutoSubmitRequest = z.infer<typeof browserAutoSubmitRequestSchema>;

export function isConsistentBrowserApplicationKey(payload: BrowserAutoSubmitRequest): boolean {
  return payload.application_key === `${payload.student_id}:${payload.job_dedupe_key}`;
}
