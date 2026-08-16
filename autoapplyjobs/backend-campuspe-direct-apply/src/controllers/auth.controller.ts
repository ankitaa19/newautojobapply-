import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AppDependencies } from '../container';
import {
  forgotPasswordRequestSchema,
  forgotPasswordResetRequestSchema,
  forgotPasswordVerifyRequestSchema,
  signinRequestSchema,
  signupRequestSchema,
  signupResendRequestSchema,
  signupVerifyRequestSchema,
} from '../schemas/auth.schema';

export function createAuthController(deps: AppDependencies) {
  return {
    async signup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = signupRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.signup({
        ...payload,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
      });
      await reply.status(201).send(result);
    },

    async verifySignup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = signupVerifyRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.verifySignup(payload);
      await reply.status(200).send(result);
    },

    async resendSignup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = signupResendRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.signup({
        ...payload,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
      });
      await reply.status(200).send(result);
    },

    async signin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = signinRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.signin(payload);
      await reply.status(200).send(result);
    },

    async requestPasswordReset(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = forgotPasswordRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.requestPasswordReset({
        ...payload,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
      });
      await reply.status(200).send(result);
    },

    async verifyPasswordReset(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = forgotPasswordVerifyRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.verifyPasswordReset(payload);
      await reply.status(200).send(result);
    },

    async resetPassword(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const payload = forgotPasswordResetRequestSchema.parse(request.body ?? {});
      const result = await deps.authService.resetPassword({
        reset_token: payload.reset_token,
        password: payload.password,
      });
      await reply.status(200).send(result);
    },
  };
}
