import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createBrowserAutoSubmitController } from '../controllers/browser-auto-submit.controller';

export async function registerBrowserAutoSubmitRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createBrowserAutoSubmitController(deps);

  app.post('/internal/n8n/browser-auto-submit', controller.apply);
}
