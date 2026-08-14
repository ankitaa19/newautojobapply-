import type { FastifyInstance } from 'fastify';

import type { AppDependencies } from '../container';

/** Cheap liveness/readiness probes: no database round trips. */
export async function registerHealthRoutes(
  app: FastifyInstance,
  deps: AppDependencies,
): Promise<void> {
  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/ready', async (_request, reply) => {
    const configured = deps.options.corsAllowedOrigins.length > 0;
    if (!configured) {
      return reply.status(503).send({ status: 'not_ready', reason: 'cors_not_configured' });
    }
    return reply.send({ status: 'ready' });
  });
}
