import pino, { type Logger, type LoggerOptions } from 'pino';

/** Values that must never reach the logs. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-campuspe-signature"]',
  'headers.authorization',
  'headers.cookie',
  '*.password',
  '*.confirm_password',
  '*.otp',
  '*.token',
  '*.reset_token',
  '*.access_token',
  '*.refresh_token',
  '*.whatsapp_number',
  '*.recipient_phone',
  '*.resume_text',
  '*.signature',
  '*.SUPABASE_SERVICE_ROLE_KEY',
  '*.N8N_AUTO_APPLY_SIGNING_SECRET',
];

export function createLoggerOptions(level: string, pretty: boolean): LoggerOptions {
  return {
    level,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    base: { service: 'campuspe-auto-apply-backend' },
    ...(pretty
      ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:standard' } } }
      : {}),
  };
}

export function createLogger(level = 'info', pretty = false): Logger {
  return pino(createLoggerOptions(level, pretty));
}

export type { Logger };
