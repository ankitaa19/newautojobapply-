import { describe, expect, it } from 'vitest';

import { N8nService } from '../../src/services/n8n.service';
import { AppError } from '../../src/utils/errors';
import { createLogger } from '../../src/utils/logger';
import { newRequestId } from '../../src/utils/ids';
import {
  FakeN8nClient,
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
  it('sends a signed timestamp and returns the validated response', async () => {
    const requestId = newRequestId();
    const { client, service: svc } = service(async (payload) => ({
      body: successfulN8nResponse((payload as { request_id: string }).request_id, 'student-1'),
      statusCode: 200,
      durationMs: 5,
    }));

    const payload = svc.buildPayload('student-1', runSettings, requestId);
    const { response } = await svc.triggerStudentAutoApply(payload);

    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]!.meta.requestId).toBe(requestId);
    expect(Number(client.calls[0]!.meta.timestamp)).toBe(
      Math.floor(fixedClock.now().getTime() / 1000),
    );
    expect(response.submitted).toBe(7);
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

  it('rejects a response whose request_id does not match the request', async () => {
    const { service: svc } = service(async () => ({
      body: successfulN8nResponse(newRequestId(), 'student-1'),
      statusCode: 200,
      durationMs: 5,
    }));
    const payload = svc.buildPayload('student-1', runSettings, newRequestId());

    await expect(svc.triggerStudentAutoApply(payload)).rejects.toMatchObject({
      code: 'N8N_INVALID_RESPONSE',
    });
  });
});
