import {
  n8nAutoApplyAcknowledgementSchema,
  n8nAutoApplyPayloadSchema,
  n8nAutoApplyResultSchema,
  type N8nAutoApplyAcknowledgement,
  type N8nAutoApplyPayload,
  type N8nAutoApplyResponse,
} from '../schemas/n8n.schema';
import type { N8nClient } from '../types/n8n.types';
import type { AutoApplyRunSettings } from '../types/auto-apply.types';
import type { Clock } from '../utils/dates';
import { unixSeconds } from '../utils/dates';
import { AppError } from '../utils/errors';
import type { Logger } from '../utils/logger';

export interface TriggerResult {
  acknowledgement: N8nAutoApplyAcknowledgement;
  durationMs: number;
}

export class N8nService {
  constructor(
    private readonly client: N8nClient,
    private readonly logger: Logger,
    private readonly clock: Clock,
  ) {}

  /**
   * Builds the trusted webhook payload. `student_id` comes from the verified
   * session only, and no test-only override fields are ever included.
   */
  buildPayload(
    studentId: string,
    settings: AutoApplyRunSettings,
    requestId: string,
  ): N8nAutoApplyPayload {
    const payload = {
      student_id: studentId,
      auto_apply: true as const,
      match_threshold: settings.match_threshold,
      max_applications: settings.max_applications,
      preferred_locations: settings.preferred_locations,
      employment_types: settings.employment_types,
      remote_preference: settings.remote_preference,
      minimum_salary: settings.minimum_salary,
      request_id: requestId,
    };

    const parsed = n8nAutoApplyPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError('INVALID_SETTINGS', {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return parsed.data;
  }

  async triggerStudentAutoApply(payload: N8nAutoApplyPayload): Promise<TriggerResult> {
    const timestamp = String(unixSeconds(this.clock.now()));
    const result = await this.client.triggerStudentAutoApply(payload, {
      requestId: payload.request_id,
      timestamp,
    });

    const parsed = n8nAutoApplyAcknowledgementSchema.safeParse(result.body);
    if (!parsed.success) {
      this.logger.error(
        {
          event: 'n8n_invalid_response',
          request_id: payload.request_id,
          issues: parsed.error.issues,
        },
        'n8n response failed schema validation',
      );
      throw new AppError('N8N_INVALID_RESPONSE', {
        internal: { request_id: payload.request_id },
      });
    }

    if (parsed.data.request_id !== payload.request_id) {
      throw new AppError('N8N_INVALID_RESPONSE', {
        internal: {
          reason: 'request_id_mismatch',
          expected: payload.request_id,
          received: parsed.data.request_id,
        },
      });
    }

    return { acknowledgement: parsed.data, durationMs: result.durationMs };
  }

  parseResult(body: unknown): N8nAutoApplyResponse {
    const parsed = n8nAutoApplyResultSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError('INVALID_REQUEST', {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return parsed.data;
  }
}
