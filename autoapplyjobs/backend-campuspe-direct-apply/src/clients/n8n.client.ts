import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../config/constants';
import { createN8nSignature } from '../security/hmac';
import type { N8nCallResult, N8nClient, N8nRequestMeta } from '../types/n8n.types';
import { AppError } from '../utils/errors';
import type { Logger } from '../utils/logger';

export interface N8nClientConfig {
  baseUrl: string;
  webhookPath: string;
  signingSecret: string;
  timeoutMs: number;
}

/**
 * Single place that knows the n8n webhook URL and how to sign requests.
 *
 * Deliberately does NOT retry: an Auto Apply run has side effects (real job
 * applications) and n8n does not yet de-duplicate by request_id, so a retry
 * could double-apply. Idempotency is enforced by the backend instead.
 */
export class HttpN8nClient implements N8nClient {
  private readonly config: N8nClientConfig;
  private readonly logger: Logger;
  private readonly fetchImpl: typeof fetch;

  constructor(config: N8nClientConfig, logger: Logger, fetchImpl: typeof fetch = fetch) {
    this.config = config;
    this.logger = logger;
    this.fetchImpl = fetchImpl;
  }

  get webhookUrl(): string {
    return new URL(this.config.webhookPath, this.config.baseUrl).toString();
  }

  async triggerStudentAutoApply(payload: unknown, meta: N8nRequestMeta): Promise<N8nCallResult> {
    const rawBody = JSON.stringify(payload);
    const signature = createN8nSignature(this.config.signingSecret, {
      timestamp: meta.timestamp,
      requestId: meta.requestId,
      rawBody,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await this.fetchImpl(this.webhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [HEADER_TIMESTAMP]: meta.timestamp,
          [HEADER_REQUEST_ID]: meta.requestId,
          [HEADER_SIGNATURE]: signature,
        },
        body: rawBody,
        signal: controller.signal,
      });

      const durationMs = Date.now() - startedAt;
      const text = await response.text();

      if (response.status >= 500) {
        this.logger.error(
          { event: 'n8n_upstream_error', request_id: meta.requestId, status: response.status },
          'n8n returned a server error',
        );
        throw new AppError('N8N_UNAVAILABLE', {
          internal: { status: response.status, body: text.slice(0, 2000) },
        });
      }
      if (response.status >= 400) {
        this.logger.error(
          { event: 'n8n_rejected_request', request_id: meta.requestId, status: response.status },
          'n8n rejected the request',
        );
        throw new AppError('N8N_INVALID_RESPONSE', {
          internal: { status: response.status, body: text.slice(0, 2000) },
        });
      }

      let body: unknown;
      try {
        body = text.length > 0 ? (JSON.parse(text) as unknown) : null;
      } catch (cause) {
        throw new AppError('N8N_INVALID_RESPONSE', {
          internal: { reason: 'non_json_body', body: text.slice(0, 2000) },
          cause,
        });
      }

      return { body, statusCode: response.status, durationMs };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        this.logger.error(
          { event: 'n8n_timeout', request_id: meta.requestId, timeout_ms: this.config.timeoutMs },
          'n8n request timed out',
        );
        throw new AppError('N8N_TIMEOUT', { internal: { timeoutMs: this.config.timeoutMs } });
      }
      throw new AppError('N8N_UNAVAILABLE', {
        internal: { reason: 'network_error' },
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
