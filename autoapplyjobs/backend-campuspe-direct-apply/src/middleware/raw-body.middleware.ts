import { Readable } from 'node:stream';

import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    /** Exact HTTP body bytes decoded as UTF-8, used for n8n callback HMAC verification. */
    rawBody?: string;
  }
}

const RAW_BODY_ROUTES = new Set([
  '/internal/n8n/auto-apply/result',
  '/internal/n8n/auto-apply/callback',
  '/internal/n8n/auto-apply/request-state',
  '/internal/n8n/campuspe-direct-apply',
  '/internal/n8n/supported-ats-apply',
  '/internal/n8n/browser-auto-submit',
  '/internal/n8n/notifications/application-submitted',
]);

export function registerRawBodyCapture(app: FastifyInstance): void {
  app.addHook('preParsing', async (request, _reply, payload) => {
    const path = request.url.split('?')[0] ?? request.url;
    if (!RAW_BODY_ROUTES.has(path)) return payload;

    const chunks: Buffer[] = [];
    for await (const chunk of payload) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    const rawBody = Buffer.concat(chunks).toString('utf8');
    request.rawBody = rawBody;
    return Readable.from([rawBody]);
  });
}
