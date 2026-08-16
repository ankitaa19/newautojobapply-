import cors from '@fastify/cors';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';

import type { AppDependencies } from './container';
import { registerErrorHandler } from './middleware/error.middleware';
import { registerRawBodyCapture } from './middleware/raw-body.middleware';
import { registerRequestId, requestIdGenerator } from './middleware/request-id.middleware';
import { registerApplicationNotificationRoutes } from './routes/application-notification.routes';
import { registerApplicationRoutes } from './routes/application.routes';
import { registerAuthRoutes } from './routes/auth.routes';
import { registerAutoApplyRoutes } from './routes/auto-apply.routes';
import { registerBrowserAutoSubmitRoutes } from './routes/browser-auto-submit.routes';
import { registerCampuspeDirectApplyRoutes } from './routes/campuspe-direct-apply.routes';
import { registerHealthRoutes } from './routes/health.routes';
import { registerJobRoutes } from './routes/job.routes';
import { registerSettingsRoutes } from './routes/settings.routes';
import { registerSupportedAtsApplyRoutes } from './routes/supported-ats-apply.routes';
import { HEADER_IDEMPOTENCY_KEY, HEADER_REQUEST_ID } from './config/constants';

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logger as FastifyBaseLogger,
    disableRequestLogging: false,
    genReqId: (request) => requestIdGenerator(request.headers[HEADER_REQUEST_ID]),
    bodyLimit: 256 * 1024,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: deps.options.corsAllowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['content-type', 'authorization', HEADER_IDEMPOTENCY_KEY],
    exposedHeaders: [HEADER_REQUEST_ID],
  });

  registerRawBodyCapture(app);
  registerRequestId(app);
  registerErrorHandler(app);

  await registerHealthRoutes(app, deps);
  await registerAuthRoutes(app, deps);
  await registerAutoApplyRoutes(app, deps);
  await registerCampuspeDirectApplyRoutes(app, deps);
  await registerSupportedAtsApplyRoutes(app, deps);
  await registerBrowserAutoSubmitRoutes(app, deps);
  await registerApplicationNotificationRoutes(app, deps);
  await registerSettingsRoutes(app, deps);
  await registerApplicationRoutes(app, deps);
  await registerJobRoutes(app, deps);

  return app;
}
