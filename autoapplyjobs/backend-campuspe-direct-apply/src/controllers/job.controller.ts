import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

import type { AppDependencies } from '../container';
import { requireStudent } from '../middleware/auth.middleware';
import { jobIdParamSchema, listJobsQuerySchema } from '../schemas/job.schema';
import { AppError } from '../utils/errors';

function parseJobQuery(query: unknown) {
  try {
    return listJobsQuerySchema.parse(query ?? {});
  } catch (error) {
    if (error instanceof ZodError) {
      throw new AppError('INVALID_JOB_QUERY', {
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    throw error;
  }
}

export function createJobController(deps: AppDependencies) {
  return {
    async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const started = deps.clock.now().getTime();
      const student = requireStudent(request);
      const query = parseJobQuery(request.query);
      const result = await deps.jobService.list(query);
      const totalPages = result.total === 0 ? 0 : Math.ceil(result.total / result.limit);

      request.log.info(
        {
          event: 'jobs_listed',
          student_id: student.student_id,
          page: result.page,
          limit: result.limit,
          result_count: result.items.length,
          duration_ms: deps.clock.now().getTime() - started,
        },
        'jobs listed',
      );

      await reply.send({
        success: true,
        jobs: result.items,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          total_pages: totalPages,
          has_next: result.page < totalPages,
          has_previous: result.page > 1,
        },
      });
    },

    async get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const { id } = jobIdParamSchema.parse(request.params);
      const job = await deps.jobService.getAvailableById(id);

      request.log.info(
        { event: 'job_viewed', student_id: student.student_id, job_id: job.id },
        'job viewed',
      );

      await reply.send({ success: true, job });
    },
  };
}
