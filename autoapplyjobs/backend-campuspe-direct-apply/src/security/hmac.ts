import { createHmac } from 'node:crypto';

import { SIGNATURE_MAX_AGE_SECONDS } from '../config/constants';
import { timingSafeEqualStrings } from './timing-safe';

export interface SignatureInput {
  /** Unix seconds, as a string, sent in X-CampusPe-Timestamp. */
  timestamp: string;
  requestId: string;
  /** The exact JSON string that will be sent as the HTTP body. */
  rawBody: string;
}

/** Deterministic signing base: `timestamp + "." + request_id + "." + raw_json_body`. */
export function buildSigningPayload({ timestamp, requestId, rawBody }: SignatureInput): string {
  return `${timestamp}.${requestId}.${rawBody}`;
}

/** HMAC-SHA256 over the signing payload, hex encoded. */
export function createN8nSignature(secret: string, input: SignatureInput): string {
  return createHmac('sha256', secret).update(buildSigningPayload(input), 'utf8').digest('hex');
}

/**
 * Verification helper. The backend only needs to create signatures today; this
 * exists so n8n parity and tests can assert the algorithm from both directions.
 */
export function verifyN8nSignature(
  secret: string,
  input: SignatureInput,
  signature: string,
): boolean {
  return timingSafeEqualStrings(createN8nSignature(secret, input), signature.trim().toLowerCase());
}

export function isTimestampFresh(
  timestamp: string,
  nowSeconds: number,
  maxAgeSeconds: number = SIGNATURE_MAX_AGE_SECONDS,
): boolean {
  const parsed = Number(timestamp);
  if (!Number.isFinite(parsed)) return false;
  const age = nowSeconds - parsed;
  return age >= -maxAgeSeconds && age <= maxAgeSeconds;
}
