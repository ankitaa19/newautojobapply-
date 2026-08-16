import { z } from 'zod';

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../config/constants';

const isoDate = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), { message: 'Invalid date' });

export const listApplicationsQuerySchema = z
  .object({
    status: z.string().trim().min(1).max(64).optional(),
    company: z.string().trim().min(1).max(120).optional(),
    source_platform: z.string().trim().min(1).max(64).optional(),
    date_from: isoDate.optional(),
    date_to: isoDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  })
  .strict();

export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;

export const applicationIdParamSchema = z.object({
  id: z.string().min(1).max(128),
});
