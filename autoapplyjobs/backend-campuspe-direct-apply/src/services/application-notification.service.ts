import type { WhatsAppClient } from '../clients/wabb.client';
import type { ApplicationNotificationRepository } from '../repositories/application-notification.repository';
import type { ApplicationService } from './application.service';
import type { StudentService } from './student.service';
import type { ApplicationSubmittedNotificationRequest } from '../schemas/application-notification.schema';
import type { Clock } from '../utils/dates';
import { toIso } from '../utils/dates';

export interface ApplicationNotificationResult {
  success: true;
  notification_key: string;
  status: 'sent' | 'failed' | 'skipped';
  duplicate: boolean;
  failure_reason: string | null;
}

export class ApplicationNotificationService {
  constructor(
    private readonly deps: {
      applicationService: ApplicationService;
      studentService: StudentService;
      notifications: ApplicationNotificationRepository;
      whatsAppClient: WhatsAppClient;
      clock: Clock;
      enabled: boolean;
    },
  ) {}

  async sendSubmittedWhatsApp(
    payload: ApplicationSubmittedNotificationRequest,
  ): Promise<ApplicationNotificationResult> {
    const notificationKey = `${payload.application_key}:whatsapp:application_submitted`;
    const application = await this.deps.applicationService.getByApplicationKey(payload.application_key);

    if (
      !application ||
      application.student_id !== payload.student_id ||
      application.status !== 'submitted' ||
      application.submitted !== true
    ) {
      return {
        success: true,
        notification_key: notificationKey,
        status: 'skipped',
        duplicate: false,
        failure_reason: 'application_not_confirmed_submitted',
      };
    }

    const existing = await this.deps.notifications.findByKey(notificationKey);
    if (existing?.status === 'sent') {
      return {
        success: true,
        notification_key: notificationKey,
        status: 'sent',
        duplicate: true,
        failure_reason: null,
      };
    }

    const message = payload.message ?? defaultSubmittedMessage(application.title, application.company_name);
    const student = await this.deps.studentService.getByStudentId(payload.student_id);
    if (!student?.whatsapp_number) {
      await this.deps.notifications.createPending({
        notification_key: notificationKey,
        application_key: payload.application_key,
        student_id: payload.student_id,
        channel: 'whatsapp',
        event: 'application_submitted',
        provider: 'wabb',
        recipient_phone: null,
        message,
      });
      await this.deps.notifications.markComplete(notificationKey, {
        status: 'failed',
        failure_reason: 'missing_whatsapp_number',
      });
      return {
        success: true,
        notification_key: notificationKey,
        status: 'failed',
        duplicate: false,
        failure_reason: 'missing_whatsapp_number',
      };
    }
    if (!student.whatsapp_verified_at) {
      await this.deps.notifications.createPending({
        notification_key: notificationKey,
        application_key: payload.application_key,
        student_id: payload.student_id,
        channel: 'whatsapp',
        event: 'application_submitted',
        provider: 'wabb',
        recipient_phone: student.whatsapp_number,
        message,
      });
      await this.deps.notifications.markComplete(notificationKey, {
        status: 'failed',
        failure_reason: 'unverified_whatsapp_number',
      });
      return {
        success: true,
        notification_key: notificationKey,
        status: 'failed',
        duplicate: false,
        failure_reason: 'unverified_whatsapp_number',
      };
    }
    if (!student.whatsapp_opt_in) {
      await this.deps.notifications.createPending({
        notification_key: notificationKey,
        application_key: payload.application_key,
        student_id: payload.student_id,
        channel: 'whatsapp',
        event: 'application_submitted',
        provider: 'wabb',
        recipient_phone: student.whatsapp_number,
        message,
      });
      await this.deps.notifications.markComplete(notificationKey, {
        status: 'skipped',
        failure_reason: 'whatsapp_opt_in_disabled',
      });
      return {
        success: true,
        notification_key: notificationKey,
        status: 'skipped',
        duplicate: false,
        failure_reason: 'whatsapp_opt_in_disabled',
      };
    }
    const pending =
      existing ??
      (await this.deps.notifications.createPending({
        notification_key: notificationKey,
        application_key: payload.application_key,
        student_id: payload.student_id,
        channel: 'whatsapp',
        event: 'application_submitted',
        provider: 'wabb',
        recipient_phone: student.whatsapp_number,
        message,
      }));

    if (!this.deps.enabled) {
      await this.deps.notifications.markComplete(notificationKey, {
        status: 'skipped',
        failure_reason: 'whatsapp_notifications_disabled',
      });
      return {
        success: true,
        notification_key: notificationKey,
        status: 'skipped',
        duplicate: pending.status === 'skipped',
        failure_reason: 'whatsapp_notifications_disabled',
      };
    }

    try {
      const sent = await this.deps.whatsAppClient.sendText({
        recipientPhone: student.whatsapp_number,
        message,
      });
      await this.deps.notifications.markComplete(notificationKey, {
        status: 'sent',
        provider_message_id: sent.provider_message_id,
        sent_at: toIso(this.deps.clock.now()),
      });
      return {
        success: true,
        notification_key: notificationKey,
        status: 'sent',
        duplicate: false,
        failure_reason: null,
      };
    } catch {
      await this.deps.notifications.markComplete(notificationKey, {
        status: 'failed',
        failure_reason: 'provider_send_failed',
      });
      return {
        success: true,
        notification_key: notificationKey,
        status: 'failed',
        duplicate: false,
        failure_reason: 'provider_send_failed',
      };
    }
  }
}

function defaultSubmittedMessage(title: string | null, company: string | null): string {
  return [
    'Application submitted',
    '',
    `Your application for ${title || 'this role'} at ${company || 'the company'} was successfully submitted by CampusPe.`,
    '',
    'You can track it anytime under Applications.',
  ].join('\n');
}
