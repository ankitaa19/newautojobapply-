import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { CampusPeJwtAuthProvider } from '../../src/auth/providers';
import { verifyHs256Jwt } from '../../src/security/jwt';
import { fixedClock } from '../helpers/fakes';

const SECRET = 'campuspe-jwt-secret';
const NOW = Math.floor(fixedClock.now().getTime() / 1000);

function sign(claims: Record<string, unknown>, alg = 'HS256', secret = SECRET): string {
  const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = encode({ alg, typ: 'JWT' });
  const body = encode(claims);
  const signature = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${signature}`;
}

describe('verifyHs256Jwt', () => {
  it('accepts a valid token', () => {
    const claims = verifyHs256Jwt(sign({ sub: 'auth-user-1', exp: NOW + 60 }), {
      secret: SECRET,
      nowSeconds: NOW,
    });
    expect(claims.sub).toBe('auth-user-1');
  });

  it('rejects a tampered signature, wrong secret and expired token', () => {
    const options = { secret: SECRET, nowSeconds: NOW };
    expect(() => verifyHs256Jwt(`${sign({ sub: 'a' })}x`, options)).toThrow();
    expect(() => verifyHs256Jwt(sign({ sub: 'a' }, 'HS256', 'other'), options)).toThrow();
    expect(() => verifyHs256Jwt(sign({ sub: 'a', exp: NOW - 60 }), options)).toThrow(/expired/);
  });

  it('rejects the alg=none downgrade', () => {
    expect(() => verifyHs256Jwt(sign({ sub: 'a' }, 'none'), { secret: SECRET, nowSeconds: NOW })).toThrow(
      /algorithm/,
    );
  });

  it('rejects unexpected issuer or audience', () => {
    const token = sign({ sub: 'a', iss: 'other', aud: 'other' });
    expect(() =>
      verifyHs256Jwt(token, { secret: SECRET, nowSeconds: NOW, issuer: 'campuspe' }),
    ).toThrow(/issuer/);
    expect(() =>
      verifyHs256Jwt(token, { secret: SECRET, nowSeconds: NOW, audience: 'campuspe' }),
    ).toThrow(/audience/);
  });
});

describe('CampusPeJwtAuthProvider', () => {
  const provider = new CampusPeJwtAuthProvider({ secret: SECRET }, fixedClock);

  it('maps a valid token to the authenticated user', async () => {
    const user = await provider.verifyAccessToken(
      sign({ sub: 'auth-user-1', email: 'asha@example.com', exp: NOW + 60 }),
    );
    expect(user).toEqual({ userId: 'auth-user-1', email: 'asha@example.com' });
  });

  it('surfaces AUTH_REQUIRED for an invalid token', async () => {
    await expect(provider.verifyAccessToken('nope')).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });
});
