import { randomUUID } from 'node:crypto';

export function newRequestId(): string {
  return randomUUID();
}

export function newIdempotencyKey(): string {
  return `auto-apply-${randomUUID()}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
