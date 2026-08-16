import { AppError } from '../utils/errors';

export interface WhatsAppSendResult {
  provider_message_id: string | null;
}

export interface WhatsAppClient {
  sendText(input: { recipientPhone: string; message: string }): Promise<WhatsAppSendResult>;
}

export class DisabledWhatsAppClient implements WhatsAppClient {
  async sendText(): Promise<WhatsAppSendResult> {
    throw new AppError('INVALID_REQUEST', { message: 'WhatsApp notifications are not configured.' });
  }
}

export class WabbWhatsAppClient implements WhatsAppClient {
  constructor(
    private readonly config: {
      baseUrl: string;
      apiKey: string;
      timeoutMs: number;
    },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async sendText(input: { recipientPhone: string; message: string }): Promise<WhatsAppSendResult> {
    const subscriber = await this.findSubscriber(input.recipientPhone);
    const response = await this.requestJson(
      `/api/v1/webhook/subscriber/${encodeURIComponent(subscriber.id)}/send_message/`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'text', value: input.message }),
      },
    );

    return { provider_message_id: extractId(response) };
  }

  private async findSubscriber(recipientPhone: string): Promise<{ id: string }> {
    const response = await this.requestJson(
      `/api/v1/webhook/subscriber/get_by_phone/${encodeURIComponent(recipientPhone)}/`,
      { method: 'GET' },
    );
    const id = extractId(response);
    if (!id) {
      throw new AppError('N8N_INVALID_RESPONSE', {
        internal: { provider: 'wabb', reason: 'subscriber_id_missing' },
      });
    }
    return { id };
  }

  private async requestJson(path: string, init: RequestInit): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const response = await this.fetchImpl(new URL(path, this.config.baseUrl), {
        ...init,
        signal: controller.signal,
        headers: {
          ...(init.headers ?? {}),
          'API-KEY': this.config.apiKey,
        },
      });
      const text = await response.text();
      const body = text ? (JSON.parse(text) as unknown) : null;
      if (!response.ok) {
        throw new AppError('N8N_INVALID_RESPONSE', {
          internal: { provider: 'wabb', status: response.status },
        });
      }
      return body;
    } catch (cause) {
      if (cause instanceof AppError) throw cause;
      throw new AppError('N8N_UNAVAILABLE', {
        internal: { provider: 'wabb', reason: cause instanceof Error ? cause.name : 'unknown' },
        cause,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

function extractId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  for (const key of ['id', 'message_id', 'messageId']) {
    if (typeof record[key] === 'string' && record[key]) return record[key];
  }
  const data = record.data;
  if (data && typeof data === 'object') return extractId(data);
  return null;
}
