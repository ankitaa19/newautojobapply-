import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createAutoApplyController } from '../controllers/auto-apply.controller';
import { createRequireStudentAuth } from '../middleware/auth.middleware';

export async function registerAutoApplyRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createAutoApplyController(deps);
  const requireAuth = createRequireStudentAuth({
    authProvider: deps.authProvider,
    studentService: deps.studentService,
  });

  app.post('/api/auto-apply/start', { preHandler: [requireAuth] }, controller.start);

  app.post('/internal/n8n/auto-apply/result', controller.receiveN8nResult);
  app.post('/internal/n8n/auto-apply/callback', controller.receiveN8nResult);
  app.post('/internal/n8n/auto-apply/request-state', controller.getN8nRequestState);

  app.get(
    '/api/auto-apply/requests/:requestId',
    { preHandler: [requireAuth] },
    controller.getRequest,
  );
  app.post(
    '/api/auto-apply/requests/:requestId/cancel',
    { preHandler: [requireAuth] },
    controller.cancelRequest,
  );
}
