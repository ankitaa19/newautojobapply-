import { z } from 'zod';

import {
  EMPLOYMENT_TYPES,
  MATCH_THRESHOLD_MAX,
  MATCH_THRESHOLD_MIN,
  MAX_APPLICATIONS_MAX,
  MAX_APPLICATIONS_MIN,
  REMOTE_PREFERENCES,
} from '../config/constants';

export const matchThresholdSchema = z
  .number()
  .int()
  .min(MATCH_THRESHOLD_MIN)
  .max(MATCH_THRESHOLD_MAX);

export const maxApplicationsSchema = z
  .number()
  .int()
  .min(MAX_APPLICATIONS_MIN)
  .max(MAX_APPLICATIONS_MAX);

export const preferredLocationsSchema = z.array(z.string().trim().min(1).max(120)).max(25);
export const employmentTypesSchema = z.array(z.enum(EMPLOYMENT_TYPES)).max(EMPLOYMENT_TYPES.length);
export const remotePreferenceSchema = z.enum(REMOTE_PREFERENCES);
export const minimumSalarySchema = z.number().nonnegative().max(100_000_000).nullable();

export const autoApplySettingsSchema = z
  .object({
    enabled: z.boolean(),
    match_threshold: matchThresholdSchema,
    max_applications: maxApplicationsSchema,
    preferred_locations: preferredLocationsSchema,
    employment_types: employmentTypesSchema,
    remote_preference: remotePreferenceSchema,
    minimum_salary: minimumSalarySchema,
  })
  .strict();

/** PUT /api/auto-apply/settings body: full settings object. */
export const updateAutoApplySettingsSchema = autoApplySettingsSchema;

export type UpdateAutoApplySettingsInput = z.infer<typeof updateAutoApplySettingsSchema>;
