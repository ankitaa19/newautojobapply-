export type NotificationChannel = 'whatsapp';
export type NotificationEvent = 'application_submitted';
export type NotificationStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface ApplicationNotificationRecord {
  notification_key: string;
  application_key: string;
  student_id: string;
  channel: NotificationChannel;
  event: NotificationEvent;
  status: NotificationStatus;
  provider: string | null;
  recipient_phone: string | null;
  message: string | null;
  provider_message_id: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
}

export interface CreateNotificationInput {
  notification_key: string;
  application_key: string;
  student_id: string;
  channel: NotificationChannel;
  event: NotificationEvent;
  provider: string | null;
  recipient_phone: string | null;
  message: string | null;
}
