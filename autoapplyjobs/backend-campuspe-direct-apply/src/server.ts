import { buildApp } from './app';
import { getEnv } from './config/env';
import { createDependencies } from './container';
import { createLogger } from './utils/logger';

async function main(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  const deps = createDependencies(env, logger);
  const app = await buildApp(deps);

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ event: 'shutdown_started', signal }, 'shutting down');
    await app.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  logger.info({ event: 'server_started', port: env.PORT }, 'server listening');
}

main().catch((error) => {
  const logger = createLogger('error');
  logger.fatal({ event: 'startup_failed', err: error }, 'failed to start server');
  process.exit(1);
});
