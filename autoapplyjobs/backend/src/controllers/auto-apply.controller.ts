import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import { HEADER_IDEMPOTENCY_KEY } from '../config/constants';
import { requireStudent } from '../middleware/auth.middleware';
import { requestIdParamSchema, startAutoApplySchema } from '../schemas/auto-apply.schema';

function readIdempotencyKey(request: FastifyRequest): string | undefined {
  const raw = request.headers[HEADER_IDEMPOTENCY_KEY];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : undefined;
}

export function createAutoApplyController(deps: AppDependencies) {
  return {
    async start(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const overrides = startAutoApplySchema.parse(request.body ?? {});
      const idempotencyKey = readIdempotencyKey(request);

      const result = await deps.autoApplyService.start({
        student,
        overrides,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });

      await reply.send(result);
    },

    async getRequest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const { requestId } = requestIdParamSchema.parse(request.params);
      const record = await deps.autoApplyService.getRequestForStudent(
        student.student_id,
        requestId,
      );

      await reply.send({
        success: true,
        request_id: record.request_id,
        status: record.status,
        started_at: record.started_at,
        finished_at: record.finished_at,
        summary: record.summary,
      });
    },
  };
}
