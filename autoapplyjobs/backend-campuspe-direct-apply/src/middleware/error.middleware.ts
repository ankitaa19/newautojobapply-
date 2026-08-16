import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import { AppError, toAppError, type ErrorCode } from '../utils/errors';

function validationCodeForRoute(route: string): ErrorCode {
  if (route.startsWith('/api/auto-apply/start') || route.startsWith('/api/settings')) {
    return 'INVALID_SETTINGS';
  }
  return 'INVALID_REQUEST';
}

function zodToAppError(error: ZodError, code: ErrorCode): AppError {
  return new AppError(code, {
    details: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });
}

/**
 * Single exit point for errors: full context is logged server-side, while the
 * client only ever sees `{ success, code, message }`.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => {
    void reply
      .status(404)
      .send({ success: false, code: 'NOT_FOUND', message: 'Resource not found.' });
    request.log.debug({ event: 'route_not_found', url: request.url });
  });

  app.setErrorHandler((error, request, reply) => {
    const route = request.routeOptions?.url ?? request.url;
    const appError =
      error instanceof ZodError
        ? zodToAppError(error, validationCodeForRoute(route))
        : error instanceof AppError
          ? error
          : toAppError(error);

    const logPayload = {
      event: 'request_failed',
      request_id: request.id,
      student_id: request.student?.student_id,
      route,
      code: appError.code,
      status: appError.statusCode,
      internal: appError.internal,
      err: appError.code === 'INTERNAL_ERROR' ? error : undefined,
    };

    if (appError.statusCode >= 500) {
      request.log.error(logPayload, appError.message);
    } else {
      request.log.warn(logPayload, appError.message);
    }

    void reply.status(appError.statusCode).send(appError.toClientPayload());
  });
}
