import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createSupportedAtsApplyController } from '../controllers/supported-ats-apply.controller';

export async function registerSupportedAtsApplyRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createSupportedAtsApplyController(deps);

  app.post('/internal/n8n/supported-ats-apply', controller.apply);
}
