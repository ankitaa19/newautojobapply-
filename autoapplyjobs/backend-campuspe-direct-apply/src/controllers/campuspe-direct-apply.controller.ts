import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../config/constants';
import { readRequiredHeader } from './auto-apply.controller';
import { campuspeDirectApplyRequestSchema } from '../schemas/campuspe-direct-apply.schema';
import { isTimestampFresh, verifyN8nSignature } from '../security/hmac';
import { unixSeconds } from '../utils/dates';
import { AppError } from '../utils/errors';

export function createCampuspeDirectApplyController(deps: AppDependencies) {
  return {
    async apply(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const timestamp = readRequiredHeader(request, HEADER_TIMESTAMP);
      const requestId = readRequiredHeader(request, HEADER_REQUEST_ID);
      const signature = readRequiredHeader(request, HEADER_SIGNATURE);
      const rawBody = request.rawBody;

      if (!rawBody || !isTimestampFresh(timestamp, unixSeconds(deps.clock.now()))) {
        throw new AppError('N8N_CALLBACK_REJECTED', {
          message: 'CampusPe Direct Apply request rejected: missing or stale signature.',
        });
      }

      const validSignature = verifyN8nSignature(
        deps.options.n8nSigningSecret,
        { timestamp, requestId, rawBody },
        signature,
      );
      if (!validSignature) {
        throw new AppError('N8N_CALLBACK_REJECTED', {
          message: 'CampusPe Direct Apply request rejected: invalid signature.',
        });
      }

      const payload = campuspeDirectApplyRequestSchema.parse(request.body ?? {});

      // The signed header request_id must match the signed body's request_id -
      // same pattern as /internal/n8n/auto-apply/result.
      if (payload.request_id !== requestId) {
        throw new AppError('INVALID_REQUEST', {
          message: 'CampusPe Direct Apply request_id header/body mismatch.',
        });
      }

      const result = await deps.campuspeDirectApplyService.apply(payload);
      await reply.status(200).send(result);
    },
  };
}
