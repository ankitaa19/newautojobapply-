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

export const supportedAtsApplyRequestSchema = z.object({
  type: z.literal('supported_ats'),
  source_platform: nullableString,
  provider_hint: nullableString,
  source_job_id: nullableString,
  capability_verified: z.boolean(),
  application_key: z.string().trim().min(1),
  request_id: z.string().trim().min(1),
  student_id: z.string().trim().min(1),
  job_dedupe_key: z.string().trim().min(1),
  job: z.object({
    title: nullableString,
    company_name: nullableString,
    job_url: nullableString,
    source_platform: nullableString,
    source_job_id: nullableString,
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

export type SupportedAtsApplyRequest = z.infer<typeof supportedAtsApplyRequestSchema>;

export function isConsistentSupportedAtsApplicationKey(
  payload: SupportedAtsApplyRequest,
): boolean {
  return payload.application_key === `${payload.student_id}:${payload.job_dedupe_key}`;
}
