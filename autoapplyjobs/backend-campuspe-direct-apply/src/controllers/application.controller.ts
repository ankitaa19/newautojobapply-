import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import { requireStudent } from '../middleware/auth.middleware';
import {
  applicationIdParamSchema,
  listApplicationsQuerySchema,
} from '../schemas/application.schema';

export function createApplicationController(deps: AppDependencies) {
  return {
    async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const query = listApplicationsQuerySchema.parse(request.query ?? {});
      const result = await deps.applicationService.listForStudent(student.student_id, query);

      await reply.send({
        success: true,
        applications: result.items,
        pagination: { page: result.page, limit: result.limit, total: result.total },
      });
    },

    async get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const { id } = applicationIdParamSchema.parse(request.params);
      const application = await deps.applicationService.getForStudent(student.student_id, id);
      await reply.send({ success: true, application });
    },
  };
}
