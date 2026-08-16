import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import { requireStudent } from '../middleware/auth.middleware';
import { updateAutoApplySettingsSchema } from '../schemas/settings.schema';

export function createSettingsController(deps: AppDependencies) {
  return {
    async get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const settings = await deps.settingsService.getForStudent(student);
      await reply.send({ success: true, settings });
    },

    async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const input = updateAutoApplySettingsSchema.parse(request.body);
      const settings = await deps.settingsService.update(student.student_id, input);
      await reply.send({ success: true, settings });
    },
  };
}
