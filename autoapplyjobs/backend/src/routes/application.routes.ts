import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createApplicationController } from '../controllers/application.controller';
import { createRequireStudentAuth } from '../middleware/auth.middleware';

export async function registerApplicationRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createApplicationController(deps);
  const requireAuth = createRequireStudentAuth({
    authProvider: deps.authProvider,
    studentService: deps.studentService,
  });

  app.get('/api/applications', { preHandler: [requireAuth] }, controller.list);
  app.get('/api/applications/:id', { preHandler: [requireAuth] }, controller.get);
}
