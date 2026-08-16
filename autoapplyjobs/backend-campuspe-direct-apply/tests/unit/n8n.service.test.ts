import { describe, expect, it } from 'vitest';

import { N8nService } from '../../src/services/n8n.service';
import { AppError } from '../../src/utils/errors';
import { createLogger } from '../../src/utils/logger';
import { newRequestId } from '../../src/utils/ids';
import {
  FakeN8nClient,
  acceptedN8nAcknowledgement,
  fixedClock,
  makeSettings,
  successfulN8nResponse,
} from '../helpers/fakes';

function service(handler: ConstructorParameters<typeof FakeN8nClient>[0]) {
  const client = new FakeN8nClient(handler);
  return { client, service: new N8nService(client, createLogger('silent'), fixedClock) };
}

const runSettings = (() => {
  const { enabled: _enabled, ...rest } = makeSettings();
  return rest;
})();

describe('N8nService.buildPayload', () => {
  it('builds the exact n8n contract from verified inputs', () => {
    const requestId = newRequestId();
    const { service: svc } = service(async () => ({ body: {}, statusCode: 200, durationMs: 1 }));

    const payload = svc.buildPayload('student-1', runSettings, requestId);

    expect(payload).toEqual({
      student_id: 'student-1',
      auto_apply: true,
      match_threshold: 75,
      max_applications: 20,
      preferred_locations: ['Bengaluru'],
      employment_types: ['full_time'],
      remote_preference: 'any',
      minimum_salary: null,
      request_id: requestId,
    });
  });

  it('never includes test-only override fields', () => {
    const { service: svc } = service(async () => ({ body: {}, statusCode: 200, durationMs: 1 }));
    const payload = svc.buildPayload('student-1', runSettings, newRequestId());

    for (const forbidden of [
      'student_override',
      'jobs_override',
      'allow_test_sample',
      'existing_application_keys',
    ]) {
      expect(payload).not.toHaveProperty(forbidden);
    }
  });

  it('rejects out-of-range settings before they reach n8n', () => {
    const { service: svc } = service(async () => ({ body: {}, statusCode: 200, durationMs: 1 }));
    expect(() =>
      svc.buildPayload('student-1', { ...runSettings, match_threshold: 140 }, newRequestId()),
    ).toThrow(AppError);
  });
});

describe('N8nService.triggerStudentAutoApply', () => {
  it('sends a signed timestamp and returns the validated acknowledgement', async () => {
    const requestId = newRequestId();
    const { client, service: svc } = service(async (payload) => ({
      body: acceptedN8nAcknowledgement((payload as { request_id: string }).request_id),
      statusCode: 200,
      durationMs: 5,
    }));

    const payload = svc.buildPayload('student-1', runSettings, requestId);
    const { acknowledgement } = await svc.triggerStudentAutoApply(payload);

    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]!.meta.requestId).toBe(requestId);
    expect(Number(client.calls[0]!.meta.timestamp)).toBe(
      Math.floor(fixedClock.now().getTime() / 1000),
    );
    expect(acknowledgement.accepted).toBe(true);
  });

  it('rejects a malformed n8n response', async () => {
    const { service: svc } = service(async () => ({
      body: { success: true, unexpected: 'shape' },
      statusCode: 200,
      durationMs: 5,
    }));
    const payload = svc.buildPayload('student-1', runSettings, newRequestId());

    await expect(svc.triggerStudentAutoApply(payload)).rejects.toMatchObject({
      code: 'N8N_INVALID_RESPONSE',
    });
  });

  it('rejects an acknowledgement whose request_id does not match the request', async () => {
    const { service: svc } = service(async () => ({
      body: acceptedN8nAcknowledgement(newRequestId()),
      statusCode: 200,
      durationMs: 5,
    }));
    const payload = svc.buildPayload('student-1', runSettings, newRequestId());

    await expect(svc.triggerStudentAutoApply(payload)).rejects.toMatchObject({
      code: 'N8N_INVALID_RESPONSE',
    });
  });

  it('parses a valid final result for the callback path', () => {
    const requestId = newRequestId();
    const { service: svc } = service(async () => ({ body: {}, statusCode: 200, durationMs: 1 }));

    const result = svc.parseResult(successfulN8nResponse(requestId, 'student-1'));

    expect(result.request_id).toBe(requestId);
    expect(result.submitted).toBe(7);
  });
});
