import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';

import type { StudentService } from '../services/student.service';
import type { AuthProvider } from '../types/auth.types';
import type { StudentRecord } from '../types/auto-apply.types';
import { AppError } from '../utils/errors';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `requireStudentAuth`; identity is never taken from the body. */
    student?: StudentRecord;
  }
}

function extractBearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) {
    throw new AppError('AUTH_REQUIRED');
  }
  const token = header.slice('bearer '.length).trim();
  if (token.length === 0) {
    throw new AppError('AUTH_REQUIRED');
  }
  return token;
}

export function createRequireStudentAuth(deps: {
  authProvider: AuthProvider;
  studentService: StudentService;
}): preHandlerAsyncHookHandler {
  return async function requireStudentAuth(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    const token = extractBearerToken(request);
    const user = await deps.authProvider.verifyAccessToken(token);
    const student = await deps.studentService.requireStudentForUser(user);
    request.student = student;
  };
}

/** Narrowing helper: throws instead of returning `undefined` for handlers. */
export function requireStudent(request: FastifyRequest): StudentRecord {
  if (!request.student) {
    throw new AppError('AUTH_REQUIRED');
  }
  return request.student;
}
