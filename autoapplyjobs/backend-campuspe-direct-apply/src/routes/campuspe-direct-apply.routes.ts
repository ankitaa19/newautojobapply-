import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createCampuspeDirectApplyController } from '../controllers/campuspe-direct-apply.controller';

export async function registerCampuspeDirectApplyRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createCampuspeDirectApplyController(deps);

  app.post('/internal/n8n/campuspe-direct-apply', controller.apply);
}
