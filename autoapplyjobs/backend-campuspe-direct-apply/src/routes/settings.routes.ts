import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createSettingsController } from '../controllers/settings.controller';
import { createRequireStudentAuth } from '../middleware/auth.middleware';

export async function registerSettingsRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createSettingsController(deps);
  const requireAuth = createRequireStudentAuth({
    authProvider: deps.authProvider,
    studentService: deps.studentService,
  });

  app.get('/api/auto-apply/settings', { preHandler: [requireAuth] }, controller.get);
  app.put('/api/auto-apply/settings', { preHandler: [requireAuth] }, controller.update);
}
