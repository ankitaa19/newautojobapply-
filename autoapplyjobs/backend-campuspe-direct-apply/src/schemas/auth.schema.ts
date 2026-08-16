import { z } from 'zod';

const password = z.string().min(8).max(128);
const otp = z.string().regex(/^\d{4}$/, 'Enter the 4-digit verification code.');

export const signupRequestSchema = z.object({
  full_name: z.string().trim().min(1).max(160),
  whatsapp_number: z.string().trim().min(6).max(32),
  email: z.string().trim().email().max(320),
  password,
});

export const signupVerifyRequestSchema = z.object({
  challenge_id: z.string().trim().min(1),
  otp,
});

export const signupResendRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  whatsapp_number: z.string().trim().min(6).max(32),
  password,
  full_name: z.string().trim().min(1).max(160),
});

export const signinRequestSchema = z.object({
  identifier: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(128),
});

export const forgotPasswordRequestSchema = z.object({
  whatsapp_number: z.string().trim().min(6).max(32),
});

export const forgotPasswordVerifyRequestSchema = z.object({
  whatsapp_number: z.string().trim().min(6).max(32),
  otp,
});

export const forgotPasswordResetRequestSchema = z
  .object({
    reset_token: z.string().trim().min(32).max(256),
    password,
    confirm_password: password,
  })
  .refine((value) => value.password === value.confirm_password, {
    path: ['confirm_password'],
    message: 'Passwords must match.',
  });

export type SignupRequest = z.infer<typeof signupRequestSchema>;
export type SigninRequest = z.infer<typeof signinRequestSchema>;
