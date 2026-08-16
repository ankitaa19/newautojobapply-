import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';
import { createApplicationNotificationController } from '../controllers/application-notification.controller';

export async function registerApplicationNotificationRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  const controller = createApplicationNotificationController(deps);

  app.post('/internal/n8n/notifications/application-submitted', controller.sendSubmittedWhatsApp);
}
