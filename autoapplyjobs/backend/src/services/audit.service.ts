import type { Logger } from '../utils/logger';

export interface AuditEvent {
  event: string;
  request_id?: string;
  student_id?: string;
  route?: string;
  status?: string;
  duration_ms?: number;
  [field: string]: unknown;
}

/**
 * Structured audit trail for Auto Apply. Currently log-only: the durable
 * `campuspe_auto_apply_audit_log` table is created in the database task, and a
 * sink can be plugged in here without touching call sites.
 */
export interface AuditSink {
  record(event: AuditEvent): Promise<void>;
}

export class AuditService {
  constructor(
    private readonly logger: Logger,
    private readonly sink?: AuditSink,
  ) {}

  async record(event: AuditEvent): Promise<void> {
    this.logger.info(event, event.event);
    if (this.sink) {
      try {
        await this.sink.record(event);
      } catch (error) {
        this.logger.warn({ event: 'audit_sink_failed', error }, 'audit sink write failed');
      }
    }
  }
}
