import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PlaywrightBrowserExecutor } from '../../src/services/playwright-browser-executor';
import type { BrowserAutoSubmitRequest } from '../../src/schemas/browser-auto-submit.schema';
import type { StudentRecord } from '../../src/types/auto-apply.types';
import { createLogger } from '../../src/utils/logger';
import { makeJob } from '../helpers/fakes';

const CHROME =
  process.env.BROWSER_AUTO_SUBMIT_CHROME_EXECUTABLE_PATH ||
  (existsSync('/usr/local/bin/google-chrome')
    ? '/usr/local/bin/google-chrome'
    : existsSync('/usr/bin/google-chrome')
      ? '/usr/bin/google-chrome'
      : '/usr/local/bin/google-chrome');

function applicationFormHtml(options: {
  includeCustom?: boolean;
  confirm?: boolean;
  extraRequired?: boolean;
}): string {
  const custom = options.includeCustom
    ? `<label for="custom">Favorite color?</label>
       <input id="custom" name="favorite_color" required />`
    : '';
  const extra = options.extraRequired
    ? `<label for="hobby">What is your hobby?</label>
       <input id="hobby" name="hobby" required />`
    : '';
  const confirmScript = options.confirm === false
    ? `document.body.innerHTML = '<p>Processing...</p>';`
    : `window.location.href = '/thanks?application_id=APP-E2E';`;

  return `<!doctype html><html><body>
    <form id="application-form" class="ashby-application-form">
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
      <label for="resume">Resume</label>
      <input id="resume" name="resume" type="file" required />
      ${custom}
      ${extra}
      <button type="submit">Submit Application</button>
    </form>
    <script>
      document.getElementById('application-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const missing = [];
        for (const el of event.target.querySelectorAll('[required]')) {
          if (el.type === 'file') {
            if (!el.files || !el.files.length) missing.push(el.name);
          } else if (!String(el.value || '').trim()) {
            missing.push(el.name || el.id);
          }
        }
        if (missing.length) {
          const alert = document.createElement('div');
          alert.setAttribute('role', 'alert');
          alert.className = 'validation-error';
          alert.textContent = 'Missing: ' + missing.join(', ');
          document.body.prepend(alert);
          return;
        }
        ${confirmScript}
      });
    </script>
  </body></html>`;
}

function makeStudent(overrides: Partial<StudentRecord> = {}): StudentRecord {
  return {
    student_id: 'TEST_STUDENT_001',
    auth_user_id: 'auth-1',
    full_name: 'Asha Rao',
    email: 'asha@example.com',
    whatsapp_number: '+919999999999',
    whatsapp_verified_at: null,
    whatsapp_opt_in: true,
    auto_apply_enabled: true,
    resume_text: 'resume',
    skills: ['TypeScript'],
    education: 'B.Tech',
    experience: '2 years',
    preferred_roles: ['Frontend Engineer'],
    ...overrides,
  };
}

function makePayload(
  overrides: Partial<BrowserAutoSubmitRequest> = {},
): BrowserAutoSubmitRequest {
  return {
    type: 'browser_auto_submit',
    application_key: 'TEST_STUDENT_001:job-key-e2e',
    request_id: 'req-e2e-1',
    student_id: 'TEST_STUDENT_001',
    job_dedupe_key: 'job-key-e2e',
    job: {
      title: 'Frontend Engineer',
      company_name: 'CampusPe Labs',
      job_url: 'https://jobs.example.com/role',
      source_platform: 'careers_page',
      match_score: 90,
    },
    student: {
      full_name: 'Asha Rao',
      email: 'asha@example.com',
      phone: '+919999999999',
      whatsapp_number: '+919999999999',
      location: 'Bengaluru',
      country: 'India',
      address: '12 MG Road',
      university: 'NIT',
      degree: 'B.Tech',
      graduation_year: 2024,
      experience: '2 years',
      resume_url: undefined,
    },
    resume_url: undefined,
    answer_bank: {
      country: 'India',
      work_authorization: 'Yes',
      visa_sponsorship_required: false,
      willing_to_relocate: true,
    },
    ...overrides,
  };
}

async function listen(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

describe('PlaywrightBrowserExecutor ATS form-opening fixtures', () => {
  let resumeServer: Server;
  let resumeUrl: string;
  let formServer: Server;
  let formBaseUrl: string;

  beforeAll(async () => {
    const resume = await listen((_req, res) => {
      const body = Buffer.from('%PDF-e2e-resume');
      res.writeHead(200, {
        'content-type': 'application/pdf',
        'content-length': String(body.length),
      });
      res.end(body);
    });
    resumeServer = resume.server;
    resumeUrl = `${resume.baseUrl}/asha-resume.pdf`;

    const form = await listen((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const html = (body: string) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(body);
      };

      if (url.pathname === '/ashby-job') {
        html(`<!doctype html><html><body>
          <h1>Ashby Software Engineer</h1>
          <p>Job description only. This is not an application form.</p>
          <header><a href="/login">Sign in</a></header>
          <button id="apply">Apply</button>
          <div id="mount"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('mount').innerHTML = ${JSON.stringify(
                applicationFormHtml({ confirm: true }),
              )};
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/greenhouse-hosted') {
        html(`<!doctype html><html><body>
          <p>Company career page gh_jid=8606885002 greenhouse-job-board</p>
          <button id="apply">Apply Now</button>
          <a href="/login">Sign in</a>
          <div id="mount"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('mount').innerHTML = ${JSON.stringify(
                applicationFormHtml({ confirm: true }),
              )};
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/popup-job') {
        html(`<!doctype html><html><body>
          <h1>Job detail</h1>
          <button id="apply">Apply</button>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              window.open('/popup-form', 'apply', 'width=800,height=600');
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/popup-form') {
        html(applicationFormHtml({ confirm: true }));
        return;
      }

      if (url.pathname === '/iframe-job') {
        html(`<!doctype html><html><body>
          <h1>Hosted job</h1>
          <button id="apply">Apply Now</button>
          <div id="frame-wrap"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('frame-wrap').innerHTML =
                '<iframe id="grnhse_iframe" src="/iframe-form" width="800" height="900"></iframe>';
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/iframe-form') {
        html(applicationFormHtml({ confirm: true }));
        return;
      }

      if (url.pathname === '/no-form') {
        html(`<!doctype html><html><body>
          <h1>Interesting role</h1>
          <p>Email careers@example.com. No application widget is present.</p>
        </body></html>`);
        return;
      }

      if (url.pathname === '/custom-question') {
        html(`<!doctype html><html><body>
          <button id="apply">Apply</button>
          <div id="mount"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('mount').innerHTML = ${JSON.stringify(
                applicationFormHtml({ includeCustom: true, confirm: true }),
              )};
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/multi-missing') {
        html(`<!doctype html><html><body>
          <button id="apply">Apply</button>
          <div id="mount"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('mount').innerHTML = ${JSON.stringify(
                applicationFormHtml({
                  includeCustom: true,
                  extraRequired: true,
                  confirm: true,
                }),
              )};
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/no-confirm') {
        html(`<!doctype html><html><body>
          <button id="apply">Apply</button>
          <div id="mount"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('mount').innerHTML = ${JSON.stringify(
                applicationFormHtml({ confirm: false }),
              )};
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/thanks') {
        html(`<!doctype html><html><body>
          <div data-testid="application-confirmation">Thank you for applying. Your application has been submitted.</div>
        </body></html>`);
        return;
      }

      if (url.pathname === '/login-nav') {
        html(`<!doctype html><html><body>
          <header><a href="/login">Sign in</a></header>
          <button id="apply">Apply</button>
          <footer>Log in to the employer portal</footer>
          <div id="mount"></div>
          <script>
            document.getElementById('apply').addEventListener('click', () => {
              document.getElementById('mount').innerHTML = ${JSON.stringify(
                applicationFormHtml({ confirm: true }),
              )};
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/captcha-job') {
        html(`<!doctype html><html><body>
          <form id="application-form">
            <div class="g-recaptcha" data-sitekey="test" style="width:100px;height:40px">captcha</div>
            <input name="first_name" required />
            <button type="submit">Submit Application</button>
          </form>
        </body></html>`);
        return;
      }

      if (url.pathname === '/greenhouse-link') {
        html(`<!doctype html><html><body>
          <p>gh_jid=123 greenhouse-job-board</p>
          <a href="/boards.greenhouse.io/application">Apply on Greenhouse</a>
        </body></html>`);
        return;
      }

      if (url.pathname === '/boards.greenhouse.io/application') {
        html(applicationFormHtml({ confirm: true }));
        return;
      }

      res.writeHead(404);
      res.end('not found');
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

  function executor() {
    return new PlaywrightBrowserExecutor({
      enabled: true,
      dryRun: false,
      executablePath: CHROME,
      timeoutMs: 30_000,
      logger: createLogger('silent'),
    });
  }

  async function runAgainst(
    path: string,
    payloadOverrides: Partial<BrowserAutoSubmitRequest> = {},
  ) {
    const targetUrl = `${formBaseUrl}${path}`;
    const payload = makePayload({
      resume_url: resumeUrl,
      student: {
        ...makePayload().student!,
        resume_url: resumeUrl,
        country: 'India',
        location: 'Bengaluru',
      },
      ...payloadOverrides,
    });
    return executor().submit({
      payload,
      job: makeJob({ job_url: targetUrl }),
      student: makeStudent(),
      targetUrl,
    });
  }

  it('opens an Ashby-style job page form after Apply and confirms submission', async () => {
    const result = await runAgainst('/ashby-job');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
      external_application_id: 'APP-E2E',
    });
  }, 90_000);

  it('opens a Greenhouse-style company-hosted page after Apply Now', async () => {
    const result = await runAgainst('/greenhouse-hosted?gh_jid=8606885002');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });
  }, 90_000);

  it('follows an exposed Greenhouse application link', async () => {
    const result = await runAgainst('/greenhouse-link?gh_jid=123');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });
  }, 90_000);

  it('fills a popup application form', async () => {
    const result = await runAgainst('/popup-job');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });
  }, 90_000);

  it('fills an iframe application form', async () => {
    const result = await runAgainst('/iframe-job');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });
  }, 90_000);

  it('returns application_form_not_found on a job landing page without a form', async () => {
    const result = await runAgainst('/no-form');
    expect(result).toMatchObject({
      status: 'needs_review',
      submitted: false,
      confirmed: false,
      failure_reason: 'application_form_not_found',
    });
  }, 60_000);

  it('does not treat landing-page Apply as the submit control', async () => {
    const result = await runAgainst('/no-form');
    expect(result.failure_reason).not.toBe('submit_button_not_found');
  }, 60_000);

  it('rejects a placeholder resume after the form is open', async () => {
    const result = await runAgainst('/ashby-job', {
      resume_url: 'https://example.com/test-student-resume.pdf',
      student: {
        full_name: 'Asha Rao',
        email: 'asha@example.com',
        country: 'India',
        resume_url: 'https://example.com/test-student-resume.pdf',
      },
    });
    expect(result.status).toBe('needs_review');
    expect(result.submitted).toBe(false);
    expect(result.failure_reason).toBe('resume_download_failed');
  }, 60_000);

  it('returns needs_review for an unknown required custom question', async () => {
    const result = await runAgainst('/custom-question');
    expect(result).toMatchObject({
      status: 'needs_review',
      submitted: false,
      confirmed: false,
      failure_reason: 'missing_required_answer',
    });
  }, 60_000);

  it('collects multiple unresolved required employer questions', async () => {
    const result = await runAgainst('/multi-missing');
    expect(result.status).toBe('needs_review');
    expect(result.failure_reason).toBe('missing_required_answer');
  }, 60_000);

  it('does not mark submitted when confirmation is absent', async () => {
    const result = await runAgainst('/no-confirm');
    expect(result).toMatchObject({
      status: 'needs_review',
      submitted: false,
      confirmed: false,
      failure_reason: 'confirmation_not_detected',
    });
  }, 60_000);

  it('does not treat header Sign in as login_required', async () => {
    const result = await runAgainst('/login-nav');
    expect(result.failure_reason).not.toBe('login_required');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });
  }, 90_000);

  it('returns manual_action_required for CAPTCHA', async () => {
    const result = await runAgainst('/captcha-job');
    expect(result).toMatchObject({
      status: 'manual_action_required',
      failure_reason: 'captcha_or_antibot',
    });
  }, 60_000);
});
