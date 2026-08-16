import type { FastifyInstance } from 'fastify';

import { HEADER_REQUEST_ID } from '../config/constants';
import { newRequestId } from '../utils/ids';

/**
 * Ensures every request has a correlation id, echoed back to the caller and
 * attached to all log lines for that request.
 */
export function registerRequestId(app: FastifyInstance): void {
  app.addHook('onRequest', async (request, reply) => {
    reply.header(HEADER_REQUEST_ID, request.id);
  });
}

export function requestIdGenerator(headerValue: unknown): string {
  return typeof headerValue === 'string' && headerValue.length > 0 && headerValue.length <= 128
    ? headerValue
    : newRequestId();
}
