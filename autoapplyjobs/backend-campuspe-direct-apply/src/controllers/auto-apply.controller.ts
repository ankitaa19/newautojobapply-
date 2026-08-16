import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import {
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../config/constants';
import { requireStudent } from '../middleware/auth.middleware';
import {
  n8nRequestStateSchema,
  requestIdParamSchema,
  startAutoApplySchema,
} from '../schemas/auto-apply.schema';
import { isTimestampFresh, verifyN8nSignature } from '../security/hmac';
import { unixSeconds } from '../utils/dates';
import { AppError } from '../utils/errors';

function readIdempotencyKey(request: FastifyRequest): string | undefined {
  const raw = request.headers[HEADER_IDEMPOTENCY_KEY];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : undefined;
}

/** Shared with other internal (n8n) controllers that verify the same HMAC contract. */
export function readRequiredHeader(request: FastifyRequest, name: string): string {
  const raw = request.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('N8N_CALLBACK_REJECTED');
  }
  return value.trim();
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

      await reply.status(202).send(result);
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

    async cancelRequest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const student = requireStudent(request);
      const { requestId } = requestIdParamSchema.parse(request.params);
      const result = await deps.autoApplyService.cancelForStudent(student.student_id, requestId);
      await reply.send(result);
    },

    async getN8nRequestState(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const timestamp = readRequiredHeader(request, HEADER_TIMESTAMP);
      const requestId = readRequiredHeader(request, HEADER_REQUEST_ID);
      const signature = readRequiredHeader(request, HEADER_SIGNATURE);
      const rawBody = request.rawBody;

      if (!rawBody || !isTimestampFresh(timestamp, unixSeconds(deps.clock.now()))) {
        await deps.autoApplyService.auditCallbackRejected({
          request_id: requestId,
          code: 'invalid_or_stale_signature',
        });
        throw new AppError('N8N_CALLBACK_REJECTED');
      }

      const validSignature = verifyN8nSignature(
        deps.options.n8nSigningSecret,
        { timestamp, requestId, rawBody },
        signature,
      );
      if (!validSignature) {
        await deps.autoApplyService.auditCallbackRejected({
          request_id: requestId,
          code: 'invalid_signature',
        });
        throw new AppError('N8N_CALLBACK_REJECTED');
      }

      const payload = n8nRequestStateSchema.parse(request.body ?? {});
      if (payload.request_id !== requestId) {
        await deps.autoApplyService.auditCallbackRejected({
          request_id: requestId,
          student_id: payload.student_id,
          code: 'request_id_mismatch',
        });
        throw new AppError('INVALID_REQUEST', {
          message: 'Request state request_id mismatch.',
        });
      }

      const response = await deps.autoApplyService.getRequestStateForN8n(payload);
      await reply.send(response);
    },

    async receiveN8nResult(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const timestamp = readRequiredHeader(request, HEADER_TIMESTAMP);
      const requestId = readRequiredHeader(request, HEADER_REQUEST_ID);
      const signature = readRequiredHeader(request, HEADER_SIGNATURE);
      const rawBody = request.rawBody;

      if (!rawBody || !isTimestampFresh(timestamp, unixSeconds(deps.clock.now()))) {
        await deps.autoApplyService.auditCallbackRejected({
          request_id: requestId,
          code: 'invalid_or_stale_signature',
        });
        throw new AppError('N8N_CALLBACK_REJECTED');
      }

      const validSignature = verifyN8nSignature(
        deps.options.n8nSigningSecret,
        { timestamp, requestId, rawBody },
        signature,
      );
      if (!validSignature) {
        await deps.autoApplyService.auditCallbackRejected({
          request_id: requestId,
          code: 'invalid_signature',
        });
        throw new AppError('N8N_CALLBACK_REJECTED');
      }

      const result = deps.autoApplyService.parseN8nResult(request.body ?? {});
      if (result.request_id !== requestId) {
        await deps.autoApplyService.auditCallbackRejected({
          request_id: requestId,
          student_id: result.student_id,
          code: 'request_id_mismatch',
        });
        throw new AppError('INVALID_REQUEST', {
          message: 'Callback request_id mismatch.',
        });
      }

      await deps.autoApplyService.auditCallbackReceived({
        request_id: result.request_id,
        student_id: result.student_id,
      });
      const response = await deps.autoApplyService.completeFromN8nResult(result);
      await reply.send(response);
    },
  };
}
