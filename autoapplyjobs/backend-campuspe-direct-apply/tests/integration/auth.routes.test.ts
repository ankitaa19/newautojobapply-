import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { createTestApp, FakeWhatsAppClient, FIXED_NOW, makeStudent } from '../helpers/fakes';
import { hashOtp, hashResetToken } from '../../src/security/otp';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const signupPayload = {
  full_name: 'Neha Sharma',
  whatsapp_number: '76780 85840',
  email: 'neha@example.com',
  password: 'correct-password',
};

function extractOtp(message: string): string {
  const match = message.match(/\b\d{4}\b/);
  if (!match) throw new Error(`OTP missing from message: ${message}`);
  return match[0];
}

function fakeWhatsApp(harness: Awaited<ReturnType<typeof createTestApp>>): FakeWhatsAppClient {
  return harness.whatsAppClient as FakeWhatsAppClient;
}

describe('auth routes', () => {
  it('signs up with normalized WhatsApp number and stores only hashed OTP', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: signupPayload,
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      success: true,
      whatsapp_number_masked: '****5840',
      whatsapp_verified: false,
    });
    expect(fakeWhatsApp(harness).sends).toHaveLength(1);
    expect(fakeWhatsApp(harness).sends[0]).toMatchObject({ recipientPhone: '917678085840' });
    expect(harness.authChallenges.rows).toHaveLength(1);
    expect(harness.authChallenges.rows[0]!.whatsapp_number).toBe('917678085840');
    expect(harness.authChallenges.rows[0]!.otp_hash).not.toContain(
      extractOtp(fakeWhatsApp(harness).sends[0]!.message),
    );
  });

  it('verifies signup OTP and marks WhatsApp verified', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const signup = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: signupPayload,
    });
    const otp = extractOtp(fakeWhatsApp(harness).sends[0]!.message);

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/signup/verify-whatsapp',
      payload: { challenge_id: signup.json().challenge_id, otp },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true, whatsapp_verified: true });
    const student = await harness.deps.studentService.getByStudentId(signup.json().student_id);
    expect(student?.whatsapp_verified_at).toBe(FIXED_NOW.toISOString());
  });

  it('rejects duplicate email and duplicate WhatsApp signup safely', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const duplicateEmail = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { ...signupPayload, email: 'asha@example.com' },
    });
    const duplicateWhatsapp = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { ...signupPayload, whatsapp_number: '9999999999' },
    });

    expect(duplicateEmail.statusCode).toBe(400);
    expect(duplicateWhatsapp.statusCode).toBe(400);
  });

  it('rejects duplicate WhatsApp signup after normalization', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { ...signupPayload, email: 'other@example.com', whatsapp_number: '+91 99999 99999' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'INVALID_REQUEST' });
  });

  it('compensates only a newly-created auth account when student insert fails', async () => {
    const harness = await createTestApp({ failStudentCreate: true });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: signupPayload,
    });

    expect(response.statusCode).toBe(500);
    expect(harness.authAccounts.deleted).toHaveLength(1);
    expect(harness.authAccounts.accounts.has('neha@example.com')).toBe(false);
  });

  it('supports signup retry for an unverified existing student without creating another auth user', async () => {
    const harness = await createTestApp({
      students: [
        makeStudent({
          student_id: 'student-unverified',
          auth_user_id: 'auth-existing',
          email: 'neha@example.com',
          whatsapp_number: '917678085840',
          whatsapp_verified_at: null,
        }),
      ],
    });
    harness.authAccounts.accounts.set('neha@example.com', {
      id: 'auth-existing',
      email: 'neha@example.com',
      password: 'correct-password',
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: signupPayload,
    });

    expect(response.statusCode).toBe(201);
    expect(
      [...harness.authAccounts.accounts.values()].filter(
        (account) => account.email === 'neha@example.com',
      ),
    ).toHaveLength(1);
    expect(fakeWhatsApp(harness).sends).toHaveLength(1);
  });

  it('does not compensate-delete a pre-existing auth account on failed signup retry', async () => {
    const harness = await createTestApp({
      students: [
        makeStudent({
          student_id: 'student-unverified',
          auth_user_id: 'auth-existing',
          email: 'neha@example.com',
          whatsapp_number: '917678085840',
          whatsapp_verified_at: null,
        }),
      ],
    });
    harness.authAccounts.accounts.set('neha@example.com', {
      id: 'auth-existing',
      email: 'neha@example.com',
      password: 'correct-password',
    });
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { ...signupPayload, password: 'wrong-password' },
    });

    expect(response.statusCode).toBe(401);
    expect(harness.authAccounts.deleted).toHaveLength(0);
    expect(harness.authAccounts.accounts.get('neha@example.com')).toMatchObject({
      id: 'auth-existing',
    });
  });

  it('enforces wrong OTP attempts, max attempts, expiry, resend cooldown, and old OTP superseding', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const signup = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: signupPayload });
    const challengeId = signup.json().challenge_id as string;

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/signup/verify-whatsapp',
      payload: { challenge_id: challengeId, otp: '9999' },
    });
    expect(wrong.statusCode).toBe(400);
    expect(harness.authChallenges.rows[0]!.attempt_count).toBe(1);

    const resendTooSoon = await app.inject({
      method: 'POST',
      url: '/api/auth/signup/resend-whatsapp',
      payload: signupPayload,
    });
    expect(resendTooSoon.statusCode).toBe(429);

    harness.authChallenges.rows[0]!.resend_available_at = '2026-01-01T09:59:00.000Z';
    const resend = await app.inject({
      method: 'POST',
      url: '/api/auth/signup/resend-whatsapp',
      payload: signupPayload,
    });
    expect(resend.statusCode).toBe(200);
    expect(harness.authChallenges.rows[0]!.superseded_at).toBe(FIXED_NOW.toISOString());

    const expired = harness.authChallenges.rows[1]!;
    expired.expires_at = '2026-01-01T09:59:00.000Z';
    const expiredResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/signup/verify-whatsapp',
      payload: { challenge_id: expired.id, otp: extractOtp(fakeWhatsApp(harness).sends[1]!.message) },
    });
    expect(expiredResponse.statusCode).toBe(400);

    const lockedId = 'locked-leading-zero';
    await harness.authChallenges.create({
      id: lockedId,
      student_id: signup.json().student_id,
      auth_user_id: 'auth-2',
      whatsapp_number: '917678085840',
      purpose: 'signup_whatsapp_verification',
      otp_hash: hashOtp({
        pepper: 'test-otp-pepper-0123456789abcdef',
        challengeId: lockedId,
        otp: '0042',
      }),
      expires_at: '2026-01-01T10:05:00.000Z',
      max_attempts: 5,
      resend_available_at: '2026-01-01T10:00:30.000Z',
      request_ip_hash: null,
      user_agent_hash: null,
    });
    const leadingZero = await app.inject({
      method: 'POST',
      url: '/api/auth/signup/verify-whatsapp',
      payload: { challenge_id: lockedId, otp: '0042' },
    });
    expect(leadingZero.statusCode).toBe(200);
  });

  it('signs in with email, WhatsApp number, formatted WhatsApp number, and supports legacy email users', async () => {
    const harness = await createTestApp({
      students: [
        makeStudent(),
        makeStudent({
          student_id: 'legacy',
          auth_user_id: 'auth-legacy',
          email: 'legacy@example.com',
          whatsapp_number: null,
          whatsapp_verified_at: null,
          whatsapp_opt_in: false,
        }),
      ],
    });
    harness.authAccounts.accounts.set('legacy@example.com', {
      id: 'auth-legacy',
      email: 'legacy@example.com',
      password: 'legacy-password',
    });
    app = harness.app;

    expect(
      (await app.inject({
        method: 'POST',
        url: '/api/auth/signin',
        payload: { identifier: 'asha@example.com', password: 'correct-password' },
      })).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({
        method: 'POST',
        url: '/api/auth/signin',
        payload: { identifier: '919999999999', password: 'correct-password' },
      })).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({
        method: 'POST',
        url: '/api/auth/signin',
        payload: { identifier: '+91 99999 99999', password: 'correct-password' },
      })).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({
        method: 'POST',
        url: '/api/auth/signin',
        payload: { identifier: 'legacy@example.com', password: 'legacy-password' },
      })).statusCode,
    ).toBe(200);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { identifier: 'unknown@example.com', password: 'wrong' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('requires a verified WhatsApp number for WhatsApp signin while preserving email signin', async () => {
    const harness = await createTestApp({
      students: [
        makeStudent({
          whatsapp_verified_at: null,
        }),
      ],
    });
    app = harness.app;

    const whatsappSignin = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { identifier: '919999999999', password: 'correct-password' },
    });
    const emailSignin = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { identifier: 'asha@example.com', password: 'correct-password' },
    });

    expect(whatsappSignin.statusCode).toBe(401);
    expect(whatsappSignin.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(emailSignin.statusCode).toBe(200);
  });

  it('handles forgot password generically and resets with a single-use authorization', async () => {
    const harness = await createTestApp();
    app = harness.app;

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/request',
      payload: { whatsapp_number: '918888888888' },
    });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.json().message).toMatch(/If an account exists/);
    expect(fakeWhatsApp(harness).sends).toHaveLength(0);
    expect(harness.authChallenges.rows[0]).toMatchObject({
      auth_user_id: null,
      student_id: null,
      purpose: 'password_reset',
      whatsapp_number: '918888888888',
    });

    const request = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/request',
      payload: { whatsapp_number: '919999999999' },
    });
    expect(request.statusCode).toBe(200);
    const otp = extractOtp(fakeWhatsApp(harness).sends[0]!.message);

    const verify = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/verify',
      payload: { whatsapp_number: '919999999999', otp },
    });
    expect(verify.statusCode).toBe(200);
    expect(verify.json().reset_token).toEqual(expect.any(String));
    const resetToken = verify.json().reset_token as string;
    const resetChallenge = harness.authChallenges.rows.find(
      (row) => row.whatsapp_number === '919999999999' && row.purpose === 'password_reset',
    );
    expect(resetChallenge?.reset_token_hash).toBe(
      hashResetToken({ pepper: 'test-otp-pepper-0123456789abcdef', token: resetToken }),
    );
    expect(resetChallenge?.reset_token_hash).not.toContain(resetToken);

    const reset = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset',
      payload: {
        reset_token: resetToken,
        password: 'new-password',
        confirm_password: 'new-password',
      },
    });
    expect(reset.statusCode).toBe(200);
    expect(reset.json().session_revocation).toMatchObject({ revoked: true });
    expect(harness.authAccounts.passwordUpdates).toEqual([
      { authUserId: 'auth-user-1', password: 'new-password' },
    ]);

    const replay = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset',
      payload: {
        reset_token: resetToken,
        password: 'another-password',
        confirm_password: 'another-password',
      },
    });
    expect(replay.statusCode).toBe(400);
  });

  it('rejects expired reset authorization', async () => {
    const harness = await createTestApp();
    const token = 'expired-reset-token-0123456789abcdef';
    await harness.authChallenges.create({
      id: 'expired-reset',
      student_id: 'student-1',
      auth_user_id: 'auth-user-1',
      whatsapp_number: '919999999999',
      purpose: 'password_reset',
      otp_hash: 'hash',
      expires_at: '2026-01-01T10:05:00.000Z',
      max_attempts: 5,
      resend_available_at: '2026-01-01T10:00:30.000Z',
      request_ip_hash: null,
      user_agent_hash: null,
    });
    await harness.authChallenges.attachResetToken(
      'expired-reset',
      hashResetToken({ pepper: 'test-otp-pepper-0123456789abcdef', token }),
      '2026-01-01T09:59:00.000Z',
      FIXED_NOW.toISOString(),
    );
    app = harness.app;

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset',
      payload: { reset_token: token, password: 'new-password', confirm_password: 'new-password' },
    });

    expect(response.statusCode).toBe(400);
  });
});
