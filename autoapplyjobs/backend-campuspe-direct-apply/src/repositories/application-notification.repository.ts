import type { SupabaseClient } from '../clients/supabase.client';
import { TABLES } from '../config/constants';
import type {
  ApplicationNotificationRecord,
  CreateNotificationInput,
  NotificationStatus,
} from '../types/notification.types';
import { AppError } from '../utils/errors';

export interface ApplicationNotificationRepository {
  findByKey(notificationKey: string): Promise<ApplicationNotificationRecord | null>;
  createPending(input: CreateNotificationInput): Promise<ApplicationNotificationRecord>;
  markComplete(
    notificationKey: string,
    input: {
      status: NotificationStatus;
      provider_message_id?: string | null;
      failure_reason?: string | null;
      sent_at?: string | null;
    },
  ): Promise<ApplicationNotificationRecord>;
}

type NotificationRow = ApplicationNotificationRecord;

const COLUMNS =
  'notification_key, application_key, student_id, channel, event, status, provider, recipient_phone, message, provider_message_id, failure_reason, created_at, updated_at, sent_at';

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === '23505');
}

export class SupabaseApplicationNotificationRepository
  implements ApplicationNotificationRepository
{
  constructor(private readonly supabase: SupabaseClient) {}

  async findByKey(notificationKey: string): Promise<ApplicationNotificationRecord | null> {
    const { data, error } = await this.supabase
      .from(TABLES.applicationNotifications)
      .select(COLUMNS)
      .eq('notification_key', notificationKey)
      .maybeSingle<NotificationRow>();

    if (error) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'findNotification', error } });
    }
    return data ?? null;
  }

  async createPending(input: CreateNotificationInput): Promise<ApplicationNotificationRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.applicationNotifications)
      .insert({
        ...input,
        status: 'pending',
        provider_message_id: null,
        failure_reason: null,
        sent_at: null,
      })
      .select(COLUMNS)
      .single<NotificationRow>();

    if (error || !data) {
      if (isUniqueViolation(error)) {
        const existing = await this.findByKey(input.notification_key);
        if (existing) return existing;
      }
      throw new AppError('DATABASE_ERROR', { internal: { op: 'createNotification', error } });
    }
    return data;
  }

  async markComplete(
    notificationKey: string,
    input: {
      status: NotificationStatus;
      provider_message_id?: string | null;
      failure_reason?: string | null;
      sent_at?: string | null;
    },
  ): Promise<ApplicationNotificationRecord> {
    const { data, error } = await this.supabase
      .from(TABLES.applicationNotifications)
      .update({
        status: input.status,
        provider_message_id: input.provider_message_id ?? null,
        failure_reason: input.failure_reason ?? null,
        sent_at: input.sent_at ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('notification_key', notificationKey)
      .select(COLUMNS)
      .single<NotificationRow>();

    if (error || !data) {
      throw new AppError('DATABASE_ERROR', { internal: { op: 'markNotificationComplete', error } });
    }
    return data;
  }
}
