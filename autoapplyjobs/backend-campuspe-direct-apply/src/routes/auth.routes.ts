import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createAuthController } from '../controllers/auth.controller';

export async function registerAuthRoutes(app: FastifyInstance, deps: AppDependencies): Promise<void> {
  const controller = createAuthController(deps);

  app.post('/api/auth/signup', controller.signup);
  app.post('/api/auth/signup/verify-whatsapp', controller.verifySignup);
  app.post('/api/auth/signup/resend-whatsapp', controller.resendSignup);
  app.post('/api/auth/signin', controller.signin);
  app.post('/api/auth/forgot-password/request', controller.requestPasswordReset);
  app.post('/api/auth/forgot-password/verify', controller.verifyPasswordReset);
  app.post('/api/auth/forgot-password/reset', controller.resetPassword);
}
