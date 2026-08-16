import { describe, expect, it } from 'vitest';

import {
  buildSigningPayload,
  createN8nSignature,
  isTimestampFresh,
  verifyN8nSignature,
} from '../../src/security/hmac';
import { timingSafeEqualStrings } from '../../src/security/timing-safe';

const SECRET = 'test-signing-secret-value';
const INPUT = {
  timestamp: '1767261600',
  requestId: '4e0a6f2e-7d18-4f45-9d3e-0a4a2f37f0c1',
  rawBody: JSON.stringify({ student_id: 'student-1', auto_apply: true }),
};

describe('n8n HMAC signing', () => {
  it('builds the documented signing payload', () => {
    expect(buildSigningPayload(INPUT)).toBe(
      `${INPUT.timestamp}.${INPUT.requestId}.${INPUT.rawBody}`,
    );
  });

  it('is deterministic for the same inputs', () => {
    expect(createN8nSignature(SECRET, INPUT)).toBe(createN8nSignature(SECRET, INPUT));
    expect(createN8nSignature(SECRET, INPUT)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces a different signature for a different body', () => {
    const other = { ...INPUT, rawBody: JSON.stringify({ student_id: 'student-2' }) };
    expect(createN8nSignature(SECRET, other)).not.toBe(createN8nSignature(SECRET, INPUT));
  });

  it('produces a different signature for a different timestamp, request id or secret', () => {
    const base = createN8nSignature(SECRET, INPUT);
    expect(createN8nSignature(SECRET, { ...INPUT, timestamp: '1767261601' })).not.toBe(base);
    expect(createN8nSignature(SECRET, { ...INPUT, requestId: 'other' })).not.toBe(base);
    expect(createN8nSignature('another-secret', INPUT)).not.toBe(base);
  });

  it('verifies its own signature and rejects tampering', () => {
    const signature = createN8nSignature(SECRET, INPUT);
    expect(verifyN8nSignature(SECRET, INPUT, signature)).toBe(true);
    expect(verifyN8nSignature(SECRET, { ...INPUT, rawBody: '{}' }, signature)).toBe(false);
    expect(verifyN8nSignature(SECRET, INPUT, `${signature.slice(0, 63)}0`)).toBe(false);
  });

  it('rejects stale timestamps outside the 5 minute window', () => {
    const now = 1767261600;
    expect(isTimestampFresh(String(now), now)).toBe(true);
    expect(isTimestampFresh(String(now - 299), now)).toBe(true);
    expect(isTimestampFresh(String(now - 301), now)).toBe(false);
    expect(isTimestampFresh('not-a-number', now)).toBe(false);
  });
});

describe('timingSafeEqualStrings', () => {
  it('compares equal and unequal strings', () => {
    expect(timingSafeEqualStrings('abc', 'abc')).toBe(true);
    expect(timingSafeEqualStrings('abc', 'abd')).toBe(false);
    expect(timingSafeEqualStrings('abc', 'abcd')).toBe(false);
  });
});
