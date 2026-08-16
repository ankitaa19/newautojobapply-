import { createHmac } from 'node:crypto';

import { timingSafeEqualStrings } from './timing-safe';

export interface JwtClaims {
  sub?: string;
  email?: string;
  iss?: string;
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  [claim: string]: unknown;
}

export interface VerifyJwtOptions {
  secret: string;
  issuer?: string;
  audience?: string;
  /** Unix seconds used for exp/nbf checks. */
  nowSeconds: number;
  clockToleranceSeconds?: number;
}

function base64UrlDecode(segment: string): string {
  return Buffer.from(segment.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function base64UrlSign(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data, 'utf8').digest('base64url');
}

/**
 * Minimal HS256 JWT verification for CampusPe session tokens. Intentionally
 * strict: unsupported algorithms (including `none`) are rejected.
 */
export function verifyHs256Jwt(token: string, options: VerifyJwtOptions): JwtClaims {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT');
  }
  const [headerSegment, payloadSegment, signature] = parts as [string, string, string];

  const header = JSON.parse(base64UrlDecode(headerSegment)) as { alg?: string; typ?: string };
  if (header.alg !== 'HS256') {
    throw new Error(`Unsupported JWT algorithm: ${String(header.alg)}`);
  }

  const expected = base64UrlSign(options.secret, `${headerSegment}.${payloadSegment}`);
  if (!timingSafeEqualStrings(expected, signature)) {
    throw new Error('Invalid JWT signature');
  }

  const claims = JSON.parse(base64UrlDecode(payloadSegment)) as JwtClaims;
  const tolerance = options.clockToleranceSeconds ?? 5;

  if (typeof claims.exp === 'number' && options.nowSeconds > claims.exp + tolerance) {
    throw new Error('JWT expired');
  }
  if (typeof claims.nbf === 'number' && options.nowSeconds + tolerance < claims.nbf) {
    throw new Error('JWT not yet valid');
  }
  if (options.issuer && claims.iss !== options.issuer) {
    throw new Error('Unexpected JWT issuer');
  }
  if (options.audience) {
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(options.audience)) {
      throw new Error('Unexpected JWT audience');
    }
  }
  if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
    throw new Error('JWT is missing sub claim');
  }

  return claims;
}
