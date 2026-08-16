import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';

export function generateFourDigitOtp(): string {
  return randomInt(0, 10_000).toString().padStart(4, '0');
}

export function hashOtp(input: { pepper: string; challengeId: string; otp: string }): string {
  return createHmac('sha256', input.pepper)
    .update(`${input.challengeId}.${input.otp}`, 'utf8')
    .digest('hex');
}

export function createResetToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashResetToken(input: { pepper: string; token: string }): string {
  return createHmac('sha256', input.pepper).update(input.token, 'utf8').digest('hex');
}

export function hashClientAddress(value: string | undefined, pepper: string): string | null {
  if (!value) return null;
  return createHash('sha256').update(`${pepper}.${value}`, 'utf8').digest('hex');
}
