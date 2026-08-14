import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';

import type { AutoApplyRequestRepository } from '../repositories/auto-apply-request.repository';
import type { Clock } from '../utils/dates';
import { hoursAgo, toIso } from '../utils/dates';
import { AppError } from '../utils/errors';
import { requireStudent } from './auth.middleware';

export interface AutoApplyRateLimitOptions {
  maxRunsPerHour: number;
}

/**
 * Per-student Auto Apply throttle. Counts are read from the request table so
 * the limit holds across backend instances rather than per process.
 */
export function createAutoApplyRateLimit(
  deps: { requests: AutoApplyRequestRepository; clock: Clock },
  options: AutoApplyRateLimitOptions,
): preHandlerAsyncHookHandler {
  return async function autoApplyRateLimit(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const student = requireStudent(request);
    const since = hoursAgo(deps.clock.now(), 1);
    const runs = await deps.requests.countStartedSince(student.student_id, toIso(since));

    if (runs >= options.maxRunsPerHour) {
      reply.header('retry-after', '3600');
      throw new AppError('RATE_LIMITED', {
        internal: { student_id: student.student_id, runs, limit: options.maxRunsPerHour },
      });
    }
  };
}
