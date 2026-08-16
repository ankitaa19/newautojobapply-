import { z } from 'zod';

export const applicationSubmittedNotificationRequestSchema = z.object({
  type: z.literal('application_submitted_whatsapp'),
  request_id: z.string().trim().min(1),
  student_id: z.string().trim().min(1),
  application_key: z.string().trim().min(1),
  recipient_phone: z.string().trim().min(6).nullable().optional(),
  message: z.string().trim().min(1).max(1200).nullable().optional(),
});

export type ApplicationSubmittedNotificationRequest = z.infer<
  typeof applicationSubmittedNotificationRequestSchema
>;
