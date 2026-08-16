import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createJobController } from '../controllers/job.controller';
import { createRequireStudentAuth } from '../middleware/auth.middleware';

export async function registerJobRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createJobController(deps);
  const requireAuth = createRequireStudentAuth({
    authProvider: deps.authProvider,
    studentService: deps.studentService,
  });

  app.get('/api/jobs', { preHandler: [requireAuth] }, controller.list);
  app.get('/api/jobs/:id', { preHandler: [requireAuth] }, controller.get);
}
