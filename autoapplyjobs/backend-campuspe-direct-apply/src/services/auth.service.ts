import { randomUUID } from 'node:crypto';

import type { AuthAccountProvider, AuthAccountSession, RevokeSessionsResult } from '../auth/accounts';
import type { WhatsAppClient } from '../clients/wabb.client';
import type { AuthChallengeRepository } from '../repositories/auth-challenge.repository';
import type { StudentRepository } from '../repositories/student.repository';
import type { AuthChallengePurpose, AuthChallengeRecord } from '../types/auth-challenge.types';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';
import { AppError } from '../utils/errors';
import type { Logger } from '../utils/logger';
import { maskWhatsappNumber, normalizeWhatsappNumber } from '../utils/whatsapp';
import {
  createResetToken,
  generateFourDigitOtp,
  hashClientAddress,
  hashOtp,
  hashResetToken,
} from '../security/otp';

export interface AuthServiceOptions {
  otpPepper: string;
  otpTtlSeconds: number;
  otpMaxAttempts: number;
  resendCooldownSeconds: number;
  resetTokenTtlSeconds: number;
  numberRateLimitPerHour: number;
  ipRateLimitPerHour: number;
}

export interface SignupResult {
  success: true;
  student_id: string;
  challenge_id: string;
  whatsapp_number_masked: string;
  whatsapp_verified: false;
}

export interface VerifySignupResult {
  success: true;
  whatsapp_verified: true;
}

export interface SigninResult {
  success: true;
  session: AuthAccountSession;
}

export interface ForgotPasswordRequestResult {
  success: true;
  message: string;
}

export interface ForgotPasswordVerifyResult {
  success: true;
  reset_token: string;
  expires_in: number;
}

export interface ForgotPasswordResetResult {
  success: true;
  session_revocation: RevokeSessionsResult;
}

const GENERIC_FORGOT_MESSAGE =
  "If an account exists for this number, we've sent a verification code.";

export class AuthService {
  constructor(
    private readonly deps: {
      students: StudentRepository;
      challenges: AuthChallengeRepository;
      authAccounts: AuthAccountProvider;
      whatsAppClient: WhatsAppClient;
      clock: Clock;
      logger: Logger;
    },
    private readonly options: AuthServiceOptions,
  ) {}

  async signup(input: {
    full_name: string;
    whatsapp_number: string;
    email: string;
    password: string;
    ip?: string;
    userAgent?: string;
  }): Promise<SignupResult> {
    const fullName = input.full_name.trim();
    const email = normalizeEmail(input.email);
    const whatsappNumber = normalizeWhatsappNumber(input.whatsapp_number);
    const existingByEmail = await this.deps.students.findByEmail(email);

    if (existingByEmail) {
      if (
        existingByEmail.whatsapp_number === whatsappNumber &&
        !existingByEmail.whatsapp_verified_at &&
        existingByEmail.email
      ) {
        await this.deps.authAccounts.signInWithEmailPassword(existingByEmail.email, input.password);
        const challenge = await this.issueChallenge({
          purpose: 'signup_whatsapp_verification',
          studentId: existingByEmail.student_id,
          authUserId: existingByEmail.auth_user_id,
          whatsappNumber,
          ip: input.ip,
          userAgent: input.userAgent,
        });
        return {
          success: true,
          student_id: existingByEmail.student_id,
          challenge_id: challenge.id,
          whatsapp_number_masked: maskWhatsappNumber(whatsappNumber),
          whatsapp_verified: false,
        };
      }
      throw new AppError('INVALID_REQUEST', {
        message: 'Could not create this account. Please check your details and try again.',
      });
    }

    const existingByWhatsapp = await this.deps.students.findByWhatsappNumber(whatsappNumber);
    if (existingByWhatsapp) {
      throw new AppError('INVALID_REQUEST', {
        message: 'Could not create this account. Please check your details and try again.',
      });
    }

    const account = await this.deps.authAccounts.createEmailPasswordAccount({
      email,
      password: input.password,
      fullName,
      whatsappNumber,
    });

    let studentId: string | null = null;
    try {
      const student = await this.deps.students.create({
        student_id: randomUUID(),
        auth_user_id: account.auth_user_id,
        full_name: fullName,
        email: account.email,
        whatsapp_number: whatsappNumber,
        whatsapp_opt_in: true,
        auto_apply_enabled: true,
      });
      studentId = student.student_id;
      const challenge = await this.issueChallenge({
        purpose: 'signup_whatsapp_verification',
        studentId: student.student_id,
        authUserId: account.auth_user_id,
        whatsappNumber,
        ip: input.ip,
        userAgent: input.userAgent,
      });
      return {
        success: true,
        student_id: student.student_id,
        challenge_id: challenge.id,
        whatsapp_number_masked: maskWhatsappNumber(whatsappNumber),
        whatsapp_verified: false,
      };
    } catch (cause) {
      if (!studentId && account.created) {
        try {
          await this.deps.authAccounts.deleteNewlyCreatedAccount(account.auth_user_id);
        } catch (cleanupCause) {
          this.deps.logger.error(
            {
              event: 'signup_compensation_failed',
              auth_user_id: account.auth_user_id,
              err: cleanupCause,
            },
            'failed to clean up newly-created auth user after signup failure',
          );
        }
      }
      throw cause;
    }
  }

  async verifySignup(input: { challenge_id: string; otp: string }): Promise<VerifySignupResult> {
    const challenge = await this.requireChallenge(input.challenge_id, 'signup_whatsapp_verification');
    await this.verifyOtp(challenge, input.otp);
    if (!challenge.student_id) {
      throw new AppError('INVALID_REQUEST', { internal: { reason: 'challenge_missing_student' } });
    }
    const nowIso = toIso(this.deps.clock.now());
    await this.deps.challenges.markVerified(challenge.id, nowIso, nowIso);
    await this.deps.students.markWhatsappVerified(challenge.student_id, nowIso);
    return { success: true, whatsapp_verified: true };
  }

  async signin(input: { identifier: string; password: string }): Promise<SigninResult> {
    const identifier = input.identifier.trim();
    if (!identifier) throw new AppError('INVALID_CREDENTIALS');

    const email = looksLikeEmail(identifier)
      ? normalizeEmail(identifier)
      : await this.emailForVerifiedWhatsapp(identifier);

    const session = await this.deps.authAccounts.signInWithEmailPassword(email, input.password);
    return { success: true, session };
  }

  async requestPasswordReset(input: {
    whatsapp_number: string;
    ip?: string;
    userAgent?: string;
  }): Promise<ForgotPasswordRequestResult> {
    const whatsappNumber = normalizeWhatsappNumber(input.whatsapp_number);
    await this.assertRateLimit(whatsappNumber, 'password_reset', input.ip);

    const student = await this.deps.students.findByWhatsappNumber(whatsappNumber);
    if (student?.auth_user_id && student.whatsapp_verified_at) {
      await this.issueChallenge({
        purpose: 'password_reset',
        studentId: student.student_id,
        authUserId: student.auth_user_id,
        whatsappNumber,
        ip: input.ip,
        userAgent: input.userAgent,
      });
    } else {
      await this.issueSilentChallenge({
        purpose: 'password_reset',
        whatsappNumber,
        ip: input.ip,
        userAgent: input.userAgent,
      });
    }

    return { success: true, message: GENERIC_FORGOT_MESSAGE };
  }

  async verifyPasswordReset(input: {
    whatsapp_number: string;
    otp: string;
  }): Promise<ForgotPasswordVerifyResult> {
    const whatsappNumber = normalizeWhatsappNumber(input.whatsapp_number);
    const challenge = await this.deps.challenges.findActiveByWhatsappNumber(
      whatsappNumber,
      'password_reset',
    );
    if (!challenge) {
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired verification code.' });
    }
    await this.verifyOtp(challenge, input.otp);
    if (!challenge.auth_user_id || !challenge.student_id) {
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired verification code.' });
    }
    const token = createResetToken();
    const now = this.deps.clock.now();
    const nowIso = toIso(now);
    await this.deps.challenges.markVerified(challenge.id, nowIso, nowIso);
    await this.deps.challenges.attachResetToken(
      challenge.id,
      hashResetToken({ pepper: this.options.otpPepper, token }),
      toIso(new Date(now.getTime() + this.options.resetTokenTtlSeconds * 1000)),
      nowIso,
    );
    return { success: true, reset_token: token, expires_in: this.options.resetTokenTtlSeconds };
  }

  async resetPassword(input: {
    reset_token: string;
    password: string;
  }): Promise<ForgotPasswordResetResult> {
    const tokenHash = hashResetToken({ pepper: this.options.otpPepper, token: input.reset_token });
    const challenge = await this.deps.challenges.findByResetTokenHash(tokenHash);
    const now = this.deps.clock.now();
    if (
      !challenge ||
      !challenge.auth_user_id ||
      !challenge.reset_token_expires_at ||
      challenge.reset_token_used_at ||
      Date.parse(challenge.reset_token_expires_at) <= now.getTime()
    ) {
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired reset authorization.' });
    }

    await this.deps.authAccounts.updatePassword(challenge.auth_user_id, input.password);
    const revocation = await this.deps.authAccounts.revokeSessionsForUser(challenge.auth_user_id);
    await this.deps.challenges.markResetTokenUsed(challenge.id, toIso(now), toIso(now));
    return { success: true, session_revocation: revocation };
  }

  private async emailForVerifiedWhatsapp(identifier: string): Promise<string> {
    const whatsappNumber = normalizeWhatsappNumber(identifier);
    const student = await this.deps.students.findByWhatsappNumber(whatsappNumber);
    if (!student?.email || !student.whatsapp_verified_at) {
      throw new AppError('INVALID_CREDENTIALS');
    }
    return student.email;
  }

  private async issueChallenge(input: {
    purpose: AuthChallengePurpose;
    studentId: string | null;
    authUserId: string | null;
    whatsappNumber: string;
    ip?: string;
    userAgent?: string;
  }): Promise<AuthChallengeRecord> {
    await this.assertRateLimit(input.whatsappNumber, input.purpose, input.ip);
    const now = this.deps.clock.now();
    const nowIso = toIso(now);
    const active = await this.deps.challenges.findActiveByWhatsappNumber(
      input.whatsappNumber,
      input.purpose,
    );
    if (active && Date.parse(active.resend_available_at) > now.getTime()) {
      throw new AppError('RATE_LIMITED');
    }
    await this.deps.challenges.supersedeActive(input.whatsappNumber, input.purpose, nowIso);

    const id = randomUUID();
    const otp = generateFourDigitOtp();
    const challenge = await this.deps.challenges.create({
      id,
      student_id: input.studentId,
      auth_user_id: input.authUserId,
      whatsapp_number: input.whatsappNumber,
      purpose: input.purpose,
      otp_hash: hashOtp({ pepper: this.options.otpPepper, challengeId: id, otp }),
      expires_at: toIso(new Date(now.getTime() + this.options.otpTtlSeconds * 1000)),
      max_attempts: this.options.otpMaxAttempts,
      resend_available_at: toIso(new Date(now.getTime() + this.options.resendCooldownSeconds * 1000)),
      request_ip_hash: hashClientAddress(input.ip, this.options.otpPepper),
      user_agent_hash: hashClientAddress(input.userAgent, this.options.otpPepper),
    });

    await this.deps.whatsAppClient.sendText({
      recipientPhone: input.whatsappNumber,
      message: otpMessage(input.purpose, otp),
    });
    return challenge;
  }

  private async issueSilentChallenge(input: {
    purpose: AuthChallengePurpose;
    whatsappNumber: string;
    ip?: string;
    userAgent?: string;
  }): Promise<AuthChallengeRecord> {
    await this.assertRateLimit(input.whatsappNumber, input.purpose, input.ip);
    const now = this.deps.clock.now();
    const nowIso = toIso(now);
    const active = await this.deps.challenges.findActiveByWhatsappNumber(
      input.whatsappNumber,
      input.purpose,
    );
    if (active && Date.parse(active.resend_available_at) > now.getTime()) {
      throw new AppError('RATE_LIMITED');
    }
    await this.deps.challenges.supersedeActive(input.whatsappNumber, input.purpose, nowIso);

    const id = randomUUID();
    const otp = generateFourDigitOtp();
    return this.deps.challenges.create({
      id,
      student_id: null,
      auth_user_id: null,
      whatsapp_number: input.whatsappNumber,
      purpose: input.purpose,
      otp_hash: hashOtp({ pepper: this.options.otpPepper, challengeId: id, otp }),
      expires_at: toIso(new Date(now.getTime() + this.options.otpTtlSeconds * 1000)),
      max_attempts: this.options.otpMaxAttempts,
      resend_available_at: toIso(new Date(now.getTime() + this.options.resendCooldownSeconds * 1000)),
      request_ip_hash: hashClientAddress(input.ip, this.options.otpPepper),
      user_agent_hash: hashClientAddress(input.userAgent, this.options.otpPepper),
    });
  }

  private async assertRateLimit(
    whatsappNumber: string,
    purpose: AuthChallengePurpose,
    ip?: string,
  ): Promise<void> {
    const sinceIso = toIso(new Date(this.deps.clock.now().getTime() - 60 * 60 * 1000));
    const numberCount = await this.deps.challenges.countRecentForWhatsappNumber(
      whatsappNumber,
      purpose,
      sinceIso,
    );
    if (numberCount >= this.options.numberRateLimitPerHour) {
      throw new AppError('RATE_LIMITED');
    }

    const ipHash = hashClientAddress(ip, this.options.otpPepper);
    if (!ipHash) return;
    const ipCount = await this.deps.challenges.countRecentForIp(ipHash, purpose, sinceIso);
    if (ipCount >= this.options.ipRateLimitPerHour) {
      throw new AppError('RATE_LIMITED');
    }
  }

  private async requireChallenge(
    challengeId: string,
    purpose: AuthChallengePurpose,
  ): Promise<AuthChallengeRecord> {
    const challenge = await this.deps.challenges.findById(challengeId);
    if (!challenge || challenge.purpose !== purpose) {
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired verification code.' });
    }
    return challenge;
  }

  private async verifyOtp(challenge: AuthChallengeRecord, otp: string): Promise<void> {
    const now = this.deps.clock.now();
    if (
      challenge.used_at ||
      challenge.superseded_at ||
      Date.parse(challenge.expires_at) <= now.getTime() ||
      challenge.attempt_count >= challenge.max_attempts
    ) {
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired verification code.' });
    }
    if (!/^\d{4}$/.test(otp)) {
      await this.deps.challenges.incrementAttempts(
        challenge.id,
        challenge.attempt_count + 1,
        toIso(now),
      );
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired verification code.' });
    }

    const candidate = hashOtp({ pepper: this.options.otpPepper, challengeId: challenge.id, otp });
    if (candidate !== challenge.otp_hash) {
      await this.deps.challenges.incrementAttempts(
        challenge.id,
        challenge.attempt_count + 1,
        toIso(now),
      );
      throw new AppError('INVALID_REQUEST', { message: 'Invalid or expired verification code.' });
    }
  }
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function looksLikeEmail(value: string): boolean {
  return value.includes('@');
}

function otpMessage(purpose: AuthChallengePurpose, otp: string): string {
  const action = purpose === 'password_reset' ? 'password reset code' : 'verification code';
  return [`CampusPe ${action}: ${otp}`, '', 'This code expires in 5 minutes.', 'Do not share it with anyone.'].join(
    '\n',
  );
}
