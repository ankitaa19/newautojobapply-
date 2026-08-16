import { z } from 'zod';

import {
  employmentTypesSchema,
  matchThresholdSchema,
  maxApplicationsSchema,
  minimumSalarySchema,
  preferredLocationsSchema,
  remotePreferenceSchema,
} from './settings.schema';

/**
 * POST /api/auto-apply/start body.
 *
 * `student_id` is deliberately rejected: identity always comes from the token.
 * Every field is optional and falls back to the student's stored settings.
 */
export const startAutoApplySchema = z
  .object({
    match_threshold: matchThresholdSchema.optional(),
    max_applications: maxApplicationsSchema.optional(),
    preferred_locations: preferredLocationsSchema.optional(),
    employment_types: employmentTypesSchema.optional(),
    remote_preference: remotePreferenceSchema.optional(),
    minimum_salary: minimumSalarySchema.optional(),
  })
  .strict();

export type StartAutoApplyInput = z.infer<typeof startAutoApplySchema>;

export const requestIdParamSchema = z.object({
  requestId: z.string().uuid(),
});

export const n8nRequestStateSchema = z.object({
  request_id: z.string().uuid(),
  student_id: z.string().min(1),
});

export type N8nRequestStateInput = z.infer<typeof n8nRequestStateSchema>;
