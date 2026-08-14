import { describe, expect, it } from 'vitest';

import { HttpN8nClient } from '../../src/clients/n8n.client';
import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
import { createLogger } from '../../src/utils/logger';

const CONFIG = {
  baseUrl: 'https://n8n.example.com',
  webhookPath: '/webhook/campuspe/student-auto-apply',
  signingSecret: 'test-signing-secret-value',
  timeoutMs: 50,
};

const META = { requestId: 'req-1', timestamp: '1767261600' };

function clientWith(fetchImpl: typeof fetch): HttpN8nClient {
  return new HttpN8nClient(CONFIG, createLogger('silent'), fetchImpl);
}

describe('HttpN8nClient', () => {
  it('posts the signed payload to the configured webhook exactly once', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const client = clientWith((async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch);

    const payload = { student_id: 'student-1', request_id: 'req-1' };
    const result = await client.triggerStudentAutoApply(payload, META);

    expect(result.statusCode).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('https://n8n.example.com/webhook/campuspe/student-auto-apply');

    const headers = seen[0]!.init.headers as Record<string, string>;
    expect(headers[HEADER_REQUEST_ID]).toBe('req-1');
    expect(headers[HEADER_TIMESTAMP]).toBe('1767261600');
    expect(headers[HEADER_SIGNATURE]).toBe(
      createN8nSignature(CONFIG.signingSecret, {
        timestamp: META.timestamp,
        requestId: META.requestId,
        rawBody: JSON.stringify(payload),
      }),
    );
  });

  it('maps a 5xx response to N8N_UNAVAILABLE without retrying', async () => {
    let calls = 0;
    const client = clientWith((async () => {
      calls += 1;
      return new Response('boom', { status: 503 });
    }) as unknown as typeof fetch);

    await expect(client.triggerStudentAutoApply({}, META)).rejects.toMatchObject({
      code: 'N8N_UNAVAILABLE',
    });
    expect(calls).toBe(1);
  });

  it('maps a 4xx response to N8N_INVALID_RESPONSE', async () => {
    const client = clientWith((async () =>
      new Response('bad request', { status: 400 })) as unknown as typeof fetch);

    await expect(client.triggerStudentAutoApply({}, META)).rejects.toMatchObject({
      code: 'N8N_INVALID_RESPONSE',
    });
  });

  it('maps a non-JSON body to N8N_INVALID_RESPONSE', async () => {
    const client = clientWith((async () =>
      new Response('<html>nope</html>', { status: 200 })) as unknown as typeof fetch);

    await expect(client.triggerStudentAutoApply({}, META)).rejects.toMatchObject({
      code: 'N8N_INVALID_RESPONSE',
    });
  });

  it('aborts and reports N8N_TIMEOUT when n8n is slow', async () => {
    const client = clientWith((async (_url: string, init: RequestInit) => {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
        init.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch);

    await expect(client.triggerStudentAutoApply({}, META)).rejects.toMatchObject({
      code: 'N8N_TIMEOUT',
    });
  });

  it('maps network failures to N8N_UNAVAILABLE', async () => {
    const client = clientWith((async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch);

    await expect(client.triggerStudentAutoApply({}, META)).rejects.toMatchObject({
      code: 'N8N_UNAVAILABLE',
    });
  });
});
