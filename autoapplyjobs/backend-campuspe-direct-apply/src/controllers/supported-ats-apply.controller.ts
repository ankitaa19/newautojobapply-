import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../config/constants';
import { supportedAtsApplyRequestSchema } from '../schemas/supported-ats-apply.schema';
import { isTimestampFresh, verifyN8nSignature } from '../security/hmac';
import { unixSeconds } from '../utils/dates';
import { AppError } from '../utils/errors';
import { readRequiredHeader } from './auto-apply.controller';

export function createSupportedAtsApplyController(deps: AppDependencies) {
  return {
    async apply(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const timestamp = readRequiredHeader(request, HEADER_TIMESTAMP);
      const requestId = readRequiredHeader(request, HEADER_REQUEST_ID);
      const signature = readRequiredHeader(request, HEADER_SIGNATURE);
      const rawBody = request.rawBody;

      if (!rawBody || !isTimestampFresh(timestamp, unixSeconds(deps.clock.now()))) {
        throw new AppError('N8N_CALLBACK_REJECTED', {
          message: 'Supported ATS Apply request rejected: missing or stale signature.',
        });
      }

      const validSignature = verifyN8nSignature(
        deps.options.n8nSigningSecret,
        { timestamp, requestId, rawBody },
        signature,
      );
      if (!validSignature) {
        throw new AppError('N8N_CALLBACK_REJECTED', {
          message: 'Supported ATS Apply request rejected: invalid signature.',
        });
      }

      const payload = supportedAtsApplyRequestSchema.parse(request.body ?? {});
      if (payload.request_id !== requestId) {
        throw new AppError('INVALID_REQUEST', {
          message: 'Supported ATS Apply request_id header/body mismatch.',
        });
      }

      request.log.info(
        {
          event: 'supported_ats_apply_started',
          request_id: payload.request_id,
          student_id: payload.student_id,
          job_dedupe_key: payload.job_dedupe_key,
          source_platform: payload.source_platform,
        },
        'supported ATS apply started',
      );

      const result = await deps.supportedAtsApplyService.apply(payload);

      request.log.info(
        {
          event: 'supported_ats_apply_completed',
          request_id: payload.request_id,
          student_id: payload.student_id,
          job_dedupe_key: payload.job_dedupe_key,
          status: result.status,
          submitted: result.submitted,
          provider: result.provider,
          provider_detected: result.provider_detected,
        },
        'supported ATS apply completed',
      );

      await reply.status(200).send(result);
    },
  };
}
