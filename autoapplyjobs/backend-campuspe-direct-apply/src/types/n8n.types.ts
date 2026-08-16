export type {
  N8nAutoApplyAcknowledgement,
  N8nApplicationResult,
  N8nAutoApplyPayload,
  N8nAutoApplyResponse,
} from '../schemas/n8n.schema';

export interface N8nRequestMeta {
  requestId: string;
  /** Unix seconds as string, sent in X-CampusPe-Timestamp. */
  timestamp: string;
}

export interface N8nCallResult {
  /** Unvalidated JSON body returned by n8n. */
  body: unknown;
  statusCode: number;
  durationMs: number;
}

export interface N8nClient {
  triggerStudentAutoApply(payload: unknown, meta: N8nRequestMeta): Promise<N8nCallResult>;
}
