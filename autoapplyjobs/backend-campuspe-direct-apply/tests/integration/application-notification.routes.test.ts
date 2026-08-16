import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
import {
  createTestApp,
  FakeWhatsAppClient,
  FIXED_NOW,
  makeStudent,
  type TestHarnessOptions,
} from '../helpers/fakes';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const SIGNING_SECRET = '0123456789abcdef0123456789abcdef';
const ROUTE = '/internal/n8n/notifications/application-submitted';

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    type: 'application_submitted_whatsapp',
    request_id: 'req-1',
    student_id: 'student-1',
    application_key: 'student-1:job-key-1',
    recipient_phone: '+919999999999',
    message:
      'Application submitted\n\nYour application for Frontend Engineer at Stripe was successfully submitted by CampusPe.',
    ...overrides,
  };
}

function signedRequest(payload: unknown, opts: { requestId?: string; timestamp?: string } = {}) {
  const rawBody = JSON.stringify(payload);
  const requestId = opts.requestId ?? (payload as { request_id: string }).request_id;
  const timestamp = opts.timestamp ?? String(Math.floor(FIXED_NOW.getTime() / 1000));
  return {
    method: 'POST' as const,
    url: ROUTE,
    headers: {
      'content-type': 'application/json',
      [HEADER_TIMESTAMP]: timestamp,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_SIGNATURE]: createN8nSignature(SIGNING_SECRET, { timestamp, requestId, rawBody }),
    },
    payload: rawBody,
  };
}

async function harnessApp(options: TestHarnessOptions = {}) {
  const harness = await createTestApp({
    applications: [
      {
        application_key: 'student-1:job-key-1',
        student_id: 'student-1',
        request_id: 'req-1',
        job_dedupe_key: 'job-key-1',
        company_name: 'Stripe',
        title: 'Frontend Engineer',
        job_url: 'https://jobs.example.com',
        match_score: 88,
        status: 'submitted',
        submitted: true,
        application_method: 'browser_auto_submit',
        source_platform: 'careers_page',
        external_application_id: 'external-1',
        failure_reason: null,
        created_at: FIXED_NOW.toISOString(),
        updated_at: FIXED_NOW.toISOString(),
        submitted_at: FIXED_NOW.toISOString(),
      },
    ],
    ...options,
  });
  app = harness.app;
  return harness;
}

describe(`POST ${ROUTE}`, () => {
  it('sends WhatsApp once after a confirmed submitted application', async () => {
    const whatsAppClient = new FakeWhatsAppClient({ provider_message_id: 'msg-1' });
    const harness = await harnessApp({ whatsAppClient });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'sent',
      duplicate: false,
      failure_reason: null,
    });
    expect(whatsAppClient.sends).toHaveLength(1);
    expect(harness.notifications.rows[0]).toMatchObject({
      status: 'sent',
      provider_message_id: 'msg-1',
    });
  });

  it('does not send duplicate WhatsApp messages on replay', async () => {
    const whatsAppClient = new FakeWhatsAppClient({ provider_message_id: 'msg-1' });
    await harnessApp({ whatsAppClient });

    await app!.inject(signedRequest(basePayload()));
    const replay = await app!.inject(signedRequest(basePayload()));

    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ status: 'sent', duplicate: true });
    expect(whatsAppClient.sends).toHaveLength(1);
  });

  it('does not send success WhatsApp before confirmed submission', async () => {
    const whatsAppClient = new FakeWhatsAppClient({ provider_message_id: 'msg-1' });
    await harnessApp({
      whatsAppClient,
      applications: [
        {
          application_key: 'student-1:job-key-1',
          student_id: 'student-1',
          request_id: 'req-1',
          job_dedupe_key: 'job-key-1',
          company_name: 'Stripe',
          title: 'Frontend Engineer',
          job_url: null,
          match_score: 88,
          status: 'needs_review',
          submitted: false,
          application_method: 'browser_auto_submit',
          source_platform: 'careers_page',
          external_application_id: null,
          failure_reason: 'confirmation_not_detected',
          created_at: FIXED_NOW.toISOString(),
          updated_at: FIXED_NOW.toISOString(),
          submitted_at: null,
        },
      ],
    });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'skipped',
      failure_reason: 'application_not_confirmed_submitted',
    });
    expect(whatsAppClient.sends).toHaveLength(0);
  });

  it('keeps application submitted when WhatsApp provider fails', async () => {
    const whatsAppClient = new FakeWhatsAppClient(new Error('provider down'));
    const harness = await harnessApp({ whatsAppClient });

    const response = await app!.inject(signedRequest(basePayload()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'failed',
      failure_reason: 'provider_send_failed',
    });
    await expect(
      harness.deps.applicationService.getByApplicationKey('student-1:job-key-1'),
    ).resolves.toMatchObject({
      status: 'submitted',
      submitted: true,
    });
  });

  it('uses persisted verified whatsapp_number instead of trusting payload recipient_phone', async () => {
    const whatsAppClient = new FakeWhatsAppClient({ provider_message_id: 'msg-1' });
    await harnessApp({ whatsAppClient });

    const response = await app!.inject(
      signedRequest(basePayload({ recipient_phone: '910000000000' })),
    );

    expect(response.statusCode).toBe(200);
    expect(whatsAppClient.sends).toEqual([
      expect.objectContaining({ recipientPhone: '919999999999' }),
    ]);
  });

  it('does not send when WhatsApp number is missing, unverified, or opted out', async () => {
    const cases = [
      {
        student: makeStudent({
          whatsapp_number: null,
          whatsapp_verified_at: null,
          whatsapp_opt_in: false,
        }),
        reason: 'missing_whatsapp_number',
      },
      {
        student: makeStudent({
          whatsapp_verified_at: null,
        }),
        reason: 'unverified_whatsapp_number',
      },
      {
        student: makeStudent({
          whatsapp_opt_in: false,
        }),
        reason: 'whatsapp_opt_in_disabled',
      },
    ];

    for (const testCase of cases) {
      await app?.close();
      const whatsAppClient = new FakeWhatsAppClient({ provider_message_id: 'msg-1' });
      const harness = await harnessApp({
        students: [testCase.student],
        whatsAppClient,
      });

      const response = await app!.inject(signedRequest(basePayload()));

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ failure_reason: testCase.reason });
      expect(whatsAppClient.sends).toHaveLength(0);
      await expect(
        harness.deps.applicationService.getByApplicationKey('student-1:job-key-1'),
      ).resolves.toMatchObject({ status: 'submitted', submitted: true });
    }
  });
});
