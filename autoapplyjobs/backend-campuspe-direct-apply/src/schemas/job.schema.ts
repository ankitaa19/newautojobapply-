import { z } from 'zod';

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../config/constants';

export const JOB_SORT_OPTIONS = ['newest', 'oldest', 'quality', 'company', 'title'] as const;
export const REMOTE_STATUS_OPTIONS = ['remote', 'hybrid', 'onsite'] as const;

const trimmedString = (max: number) => z.string().trim().min(1).max(max);

const skillsSchema = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    const entries = Array.isArray(value) ? value : value.split(',');
    const skills = entries.map((entry) => entry.trim()).filter(Boolean);
    return skills.length > 0 ? skills.slice(0, 25) : undefined;
  });

export const listJobsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    sort: z.enum(JOB_SORT_OPTIONS).default('newest'),
    search: trimmedString(160).optional(),
    city: trimmedString(120).optional(),
    state: trimmedString(120).optional(),
    country: trimmedString(120).optional(),
    location: trimmedString(180).optional(),
    remote_status: z.enum(REMOTE_STATUS_OPTIONS).optional(),
    employment_type: trimmedString(80).optional(),
    role_category: trimmedString(120).optional(),
    department: trimmedString(120).optional(),
    category: trimmedString(120).optional(),
    experience_max: z.coerce.number().nonnegative().max(100).optional(),
    minimum_salary: z.coerce.number().nonnegative().max(1_000_000_000).optional(),
    skills: skillsSchema,
  })
  .strict();

export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;

export const jobIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'Job id must be a positive integer.'),
});
