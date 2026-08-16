import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const workflowPath = resolve(
  __dirname,
  '../../../n8n/workflows/Campuspe-Student Auto Apply.json',
);

function workflow() {
  return JSON.parse(readFileSync(workflowPath, 'utf8')) as {
    nodes: Array<{ name: string; parameters: Record<string, unknown> }>;
    connections: Record<string, unknown>;
  };
}

function findNode(name: string) {
  const found = workflow().nodes.find((node) => node.name === name);
  if (!found) throw new Error(`missing node ${name}`);
  return found;
}

describe('Supported ATS workflow branch', () => {
  it('checks backend request state before each application attempt', () => {
    const sign = findNode('Sign Request State Check');
    const http = findNode('Check Request Still Active');
    const decision = findNode('Apply Request State Decision');
    const connections = workflow().connections as Record<string, unknown>;

    expect(String(sign.parameters.jsCode)).toContain('JSON.stringify(request_body)');
    expect(String(sign.parameters.jsCode)).toContain('$vars.N8N_AUTO_APPLY_SIGNING_SECRET');
    expect(http.parameters).toMatchObject({
      method: 'POST',
      url: '={{ $vars.CAMPUSPE_BACKEND_REQUEST_STATE_URL }}',
      contentType: 'raw',
      body: '={{ $json.rawBody }}',
    });
    expect(String(decision.parameters.jsCode)).toContain('body.active === true');
    expect(JSON.stringify(connections['Request Still Active?'])).toContain(
      'Determine Application Method',
    );
    expect(JSON.stringify(connections['Request Still Active?'])).toContain(
      'Loop Over Jobs (Batch 1)',
    );
  });

  it('signs Supported ATS Apply requests with the shared HMAC contract', () => {
    const sign = findNode('Sign Supported ATS Apply Request');
    const code = String(sign.parameters.jsCode);

    expect(code).toContain('JSON.stringify(j.request_body)');
    expect(code).toContain('$vars.N8N_AUTO_APPLY_SIGNING_SECRET');
    expect(code).toContain('${timestamp}.${requestId}.${rawBody}');
  });

  it('sends Supported ATS Apply as signed raw JSON without generic auth credentials', () => {
    const http = findNode('Supported ATS Apply');

    expect(http.parameters).toMatchObject({
      method: 'POST',
      url: '={{ $vars.CAMPUSPE_SUPPORTED_ATS_APPLY_URL }}',
      sendHeaders: true,
      sendBody: true,
      contentType: 'raw',
      body: '={{ $json.rawBody }}',
    });
    expect(JSON.stringify(http.parameters)).toContain('x-campuspe-signature');
    expect(JSON.stringify(http.parameters)).not.toContain('genericCredentialType');
  });

  it('preserves controlled backend statuses in ATS Normalize Result', () => {
    const normalize = findNode('ATS Normalize Result');
    const code = String(normalize.parameters.jsCode);

    expect(code).toContain("'submitted'");
    expect(code).toContain("'already_applied'");
    expect(code).toContain("'needs_review'");
    expect(code).toContain("'manual_action_required'");
    expect(code).toContain("'failed'");
    expect(code).toContain("'unrecognized_provider_status'");
  });
});
