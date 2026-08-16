import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../config/constants';
import { applicationSubmittedNotificationRequestSchema } from '../schemas/application-notification.schema';
import { isTimestampFresh, verifyN8nSignature } from '../security/hmac';
import { unixSeconds } from '../utils/dates';
import { AppError } from '../utils/errors';
import { readRequiredHeader } from './auto-apply.controller';

export function createApplicationNotificationController(deps: AppDependencies) {
  return {
    async sendSubmittedWhatsApp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const timestamp = readRequiredHeader(request, HEADER_TIMESTAMP);
      const requestId = readRequiredHeader(request, HEADER_REQUEST_ID);
      const signature = readRequiredHeader(request, HEADER_SIGNATURE);
      const rawBody = request.rawBody;

      if (!rawBody || !isTimestampFresh(timestamp, unixSeconds(deps.clock.now()))) {
        throw new AppError('N8N_CALLBACK_REJECTED', {
          message: 'WhatsApp notification request rejected: missing or stale signature.',
        });
      }

      const validSignature = verifyN8nSignature(
        deps.options.n8nSigningSecret,
        { timestamp, requestId, rawBody },
        signature,
      );
      if (!validSignature) {
        throw new AppError('N8N_CALLBACK_REJECTED', {
          message: 'WhatsApp notification request rejected: invalid signature.',
        });
      }

      const payload = applicationSubmittedNotificationRequestSchema.parse(request.body ?? {});
      if (payload.request_id !== requestId) {
        throw new AppError('INVALID_REQUEST', {
          message: 'WhatsApp notification request_id header/body mismatch.',
        });
      }

      const result = await deps.applicationNotificationService.sendSubmittedWhatsApp(payload);
      await reply.status(200).send(result);
    },
  };
}
