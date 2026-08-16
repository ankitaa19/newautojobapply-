import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  HEADER_REQUEST_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from '../../src/config/constants';
import { createN8nSignature } from '../../src/security/hmac';
import { PlaywrightBrowserExecutor } from '../../src/services/playwright-browser-executor';
import { createLogger } from '../../src/utils/logger';
import {
  createTestApp,
  FIXED_NOW,
  makeJob,
  makeStudent,
} from '../helpers/fakes';

const CHROME =
  process.env.BROWSER_AUTO_SUBMIT_CHROME_EXECUTABLE_PATH ||
  '/usr/local/bin/google-chrome';

const SIGNING_SECRET = '0123456789abcdef0123456789abcdef';
const ROUTE = '/internal/n8n/browser-auto-submit';

let app: FastifyInstance | undefined;
let resumeServer: Server;
let formServer: Server;
let resumeUrl = '';
let formBaseUrl = '';

async function listen(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

beforeAll(async () => {
  const resume = await listen((_req, res) => {
    const body = Buffer.from('%PDF-campuspe-controlled-resume');
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-length': String(body.length),
    });
    res.end(body);
  });
  resumeServer = resume.server;
  resumeUrl = `${resume.baseUrl}/TEST_STUDENT_001-resume.pdf`;

  const form = await listen((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/apply') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><html><body>
        <form id="application-form">
          <label for="first">First Name</label>
          <input id="first" name="first_name" required />
          <label for="last">Last Name</label>
          <input id="last" name="last_name" required />
          <label for="email">Email</label>
          <input id="email" name="email" type="email" required />
          <label for="country">Country</label>
          <select id="country" name="country" required>
            <option value="">Select</option>
            <option value="India">India</option>
          </select>
          <fieldset>
            <legend>Authorized to work?</legend>
            <label><input type="radio" name="work_auth" value="Yes" required /> Yes</label>
            <label><input type="radio" name="work_auth" value="No" /> No</label>
          </fieldset>
          <label for="city">City</label>
          <input id="city" role="combobox" aria-autocomplete="list" name="city" required />
          <ul role="listbox">
            <li role="option">Bengaluru</li>
          </ul>
          <label><input type="checkbox" name="consent" required /> I agree to the privacy policy</label>
          <label for="resume">Resume</label>
          <input id="resume" name="resume" type="file" required />
          <button type="submit">Submit Application</button>
        </form>
        <script>
          const city = document.getElementById('city');
          document.querySelectorAll('[role=option]').forEach((opt) => {
            opt.addEventListener('click', () => { city.value = opt.textContent; });
          });
          document.querySelector('form').addEventListener('submit', (event) => {
            event.preventDefault();
            const data = new FormData(event.target);
            if (!data.get('first_name') || !data.get('last_name') || !data.get('email') || !data.get('country') || !data.get('work_auth') || !data.get('city') || !data.get('consent') || !data.get('resume')) {
              const alert = document.createElement('div');
              alert.setAttribute('role', 'alert');
              alert.textContent = 'Please complete all required fields';
              document.body.prepend(alert);
              return;
            }
            window.location.href = '/thanks?application_id=CTRL-E2E-001';
          });
        </script>
      </body></html>`);
      return;
    }
    if (url.pathname === '/thanks') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><html><body>
        <div data-testid="application-confirmation">
          Thank you for applying. Your application has been submitted.
        </div>
      </body></html>`);
      return;
    }
    res.writeHead(404);
    res.end('missing');
  });
  formServer = form.server;
  formBaseUrl = form.baseUrl;
});

afterAll(async () => {
  await Promise.all([
    new Promise<void>((resolve) => resumeServer.close(() => resolve())),
    new Promise<void>((resolve) => formServer.close(() => resolve())),
  ]);
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('controlled browser auto-submit end-to-end', () => {
  it('submits through HTTP route + real Playwright executor and persists submitted', async () => {
    const targetUrl = `${formBaseUrl}/apply`;
    const executor = new PlaywrightBrowserExecutor({
      enabled: true,
      dryRun: false,
      executablePath: CHROME,
      timeoutMs: 45_000,
      logger: createLogger('silent'),
    });

    const harness = await createTestApp({
      students: [
        makeStudent({
          student_id: 'TEST_STUDENT_001',
          full_name: 'Asha Rao',
          email: 'asha@campuspe-test.example',
          skills: ['TypeScript', 'React'],
          experience: '2 years',
        }),
      ],
      jobs: [
        makeJob({
          dedupe_key: 'controlled-fixture-job',
          job_url: targetUrl,
          source_platform: 'careers_page',
          apply_supported: false,
          campuspe_direct: false,
          is_active: true,
          expires_at: '2026-12-01T00:00:00.000Z',
        }),
      ],
      browserExecutor: executor,
      allowLocalhostApplicationUrls: true,
    });
    app = harness.app;

    await harness.requests.create({
      request_id: 'req-controlled-e2e',
      student_id: 'TEST_STUDENT_001',
      idempotency_key: 'idem-controlled-e2e',
      settings: {
        match_threshold: 75,
        max_applications: 5,
        preferred_locations: ['Bengaluru'],
        employment_types: ['full_time'],
        remote_preference: 'any',
        minimum_salary: null,
      },
      status: 'running',
      started_at: FIXED_NOW.toISOString(),
    });

    const payload = {
      type: 'browser_auto_submit',
      application_key: 'TEST_STUDENT_001:controlled-fixture-job',
      request_id: 'req-controlled-e2e',
      student_id: 'TEST_STUDENT_001',
      job_dedupe_key: 'controlled-fixture-job',
      job: {
        title: 'Frontend Engineer',
        company_name: 'CampusPe Controlled ATS',
        job_url: targetUrl,
        source_platform: 'careers_page',
        match_score: 92,
      },
      student: {
        full_name: 'Asha Rao',
        email: 'asha@campuspe-test.example',
        phone: '+919999999999',
        whatsapp_number: '+919999999999',
        location: 'Bengaluru',
        country: 'India',
        resume_url: resumeUrl,
      },
      resume_url: resumeUrl,
      answer_bank: {
        country: 'India',
        current_city: 'Bengaluru',
        work_authorization: 'Yes',
      },
      instructions: {
        submit: true,
        detect_confirmation: true,
        fill_from_answer_bank_only: true,
      },
      policy: {
        bypass_captcha: false,
        bypass_login: false,
        bypass_mfa: false,
        bypass_assessment: false,
      },
    };

    const rawBody = JSON.stringify(payload);
    const timestamp = String(Math.floor(FIXED_NOW.getTime() / 1000));
    const response = await app.inject({
      method: 'POST',
      url: ROUTE,
      headers: {
        'content-type': 'application/json',
        [HEADER_TIMESTAMP]: timestamp,
        [HEADER_REQUEST_ID]: payload.request_id,
        [HEADER_SIGNATURE]: createN8nSignature(SIGNING_SECRET, {
          timestamp,
          requestId: payload.request_id,
          rawBody,
        }),
      },
      payload: rawBody,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      submitted: true,
      status: 'submitted',
      confirmed: true,
      external_application_id: 'CTRL-E2E-001',
    });

    await expect(
      harness.deps.applicationService.getByApplicationKey(
        'TEST_STUDENT_001:controlled-fixture-job',
      ),
    ).resolves.toMatchObject({
      status: 'submitted',
      submitted: true,
      application_method: 'browser_auto_submit',
      external_application_id: 'CTRL-E2E-001',
      failure_reason: null,
    });
  }, 120_000);
});
