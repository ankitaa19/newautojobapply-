import { z } from 'zod';

/**
 * Exact payload contract sent by n8n's `CampusPe Build Request` node (see
 * `Campuspe Build Request` code node: `type: 'campuspe_direct'`). The
 * `.strict()` on the top level is deliberately omitted so additive fields
 * n8n may add later do not break this endpoint; the fields we depend on are
 * all required.
 */
export const campuspeDirectApplyRequestSchema = z.object({
  type: z.literal('campuspe_direct'),
  application_key: z.string().min(1),
  request_id: z.string().min(1),
  student_id: z.string().min(1),
  job_dedupe_key: z.string().min(1),
  job: z.object({
    title: z.string().nullable().optional(),
    company_name: z.string().nullable().optional(),
    job_url: z.string().nullable().optional(),
    source_platform: z.string().nullable().optional(),
    match_score: z.coerce.number().nullable().optional(),
  }),
  student: z
    .object({
      full_name: z.string().nullable().optional(),
      email: z.string().nullable().optional(),
      whatsapp_number: z.string().nullable().optional(),
      phone: z.string().nullable().optional(),
      resume_url: z.string().nullable().optional(),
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

export type CampuspeDirectApplyRequest = z.infer<typeof campuspeDirectApplyRequestSchema>;

/** Defense-in-depth: the application_key must actually equal `${student_id}:${job_dedupe_key}`. */
export function isConsistentApplicationKey(payload: CampuspeDirectApplyRequest): boolean {
  return payload.application_key === `${payload.student_id}:${payload.job_dedupe_key}`;
}
