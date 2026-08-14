import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createAutoApplyController } from '../controllers/auto-apply.controller';
import { createRequireStudentAuth } from '../middleware/auth.middleware';
import { createAutoApplyRateLimit } from '../middleware/rate-limit.middleware';

export async function registerAutoApplyRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createAutoApplyController(deps);
  const requireAuth = createRequireStudentAuth({
    authProvider: deps.authProvider,
    studentService: deps.studentService,
  });
  const rateLimit = createAutoApplyRateLimit(
    { requests: deps.requests, clock: deps.clock },
    { maxRunsPerHour: deps.options.maxRunsPerHour },
  );

  app.post('/api/auto-apply/start', { preHandler: [requireAuth, rateLimit] }, controller.start);

  app.get(
    '/api/auto-apply/requests/:requestId',
    { preHandler: [requireAuth] },
    controller.getRequest,
  );
}
