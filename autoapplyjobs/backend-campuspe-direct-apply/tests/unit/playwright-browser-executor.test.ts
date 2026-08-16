import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { detectAts } from '../../src/services/browser-ats';
import {
  answerMatchesChoice,
  fullNameParts,
  isConsentCheckbox,
  isPlaceholderResumeUrl,
  matchAnswer,
} from '../../src/services/browser-form-answers';
import { PlaywrightBrowserExecutor } from '../../src/services/playwright-browser-executor';
import type { BrowserAutoSubmitRequest } from '../../src/schemas/browser-auto-submit.schema';
import type { StudentRecord } from '../../src/types/auto-apply.types';
import { createLogger } from '../../src/utils/logger';
import { makeJob } from '../helpers/fakes';

const CHROME =
  process.env.BROWSER_AUTO_SUBMIT_CHROME_EXECUTABLE_PATH ||
  '/usr/local/bin/google-chrome';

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
    skills: ['TypeScript', 'React'],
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
    application_key: 'TEST_STUDENT_001:job-key-1',
    request_id: 'req-1',
    student_id: 'TEST_STUDENT_001',
    job_dedupe_key: 'job-key-1',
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
      notice_period: '30 days',
      salary_expectation: 1200000,
      linkedin: 'https://linkedin.com/in/asha',
      github: 'https://github.com/asha',
      portfolio: 'https://asha.dev',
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

describe('detectAts', () => {
  it('detects Greenhouse via gh_jid on a company-hosted URL', () => {
    expect(
      detectAts('https://www.brex.com/careers/8606885002?gh_jid=8606885002'),
    ).toBe('greenhouse');
  });

  it('detects Ashby from ashby host and page evidence', () => {
    expect(detectAts('https://jobs.ashbyhq.com/campuspe/123')).toBe('ashby');
    expect(detectAts('https://company.com/jobs/1', 'data-ashby application root')).toBe(
      'ashby',
    );
  });

  it('detects Lever and Workday', () => {
    expect(detectAts('https://jobs.lever.co/company/abc')).toBe('lever');
    expect(detectAts('https://company.wd5.myworkdayjobs.com/en-US/Careers')).toBe(
      'workday',
    );
  });
});

describe('answer matching helpers', () => {
  it('derives first and last name', () => {
    expect(fullNameParts('Asha Rao')).toEqual({ first: 'Asha', last: 'Rao' });
  });

  it('matches country and name fields', () => {
    const answers = {
      first_name: 'Asha',
      last_name: 'Rao',
      country: 'India',
      full_name: 'Asha Rao',
    };
    expect(matchAnswer('First Name', answers)).toBe('Asha');
    expect(matchAnswer('Last Name', answers)).toBe('Rao');
    expect(matchAnswer('Country', answers)).toBe('India');
  });

  it('matches yes/no radio choices and consent checkboxes', () => {
    expect(answerMatchesChoice('Yes', 'Yes - I am authorized')).toBe(true);
    expect(answerMatchesChoice('No', 'No')).toBe(true);
    expect(isConsentCheckbox('I agree to the privacy policy')).toBe(true);
  });

  it('rejects placeholder resume URLs', () => {
    expect(isPlaceholderResumeUrl('https://example.com/test-student-resume.pdf')).toBe(
      true,
    );
    expect(isPlaceholderResumeUrl('https://files.campuspe.com/resume.pdf')).toBe(false);
  });
});

describe('PlaywrightBrowserExecutor controlled fixtures', () => {
  let resumeServer: Server;
  let resumeUrl: string;
  let formServer: Server;
  let formBaseUrl: string;

  beforeAll(async () => {
    const resume = await listen((_req, res) => {
      const body = Buffer.from('%PDF-resume');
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
      if (url.pathname === '/sign-in-nav') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <header><a href="/login">Sign in</a></header>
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
              <option value="USA">USA</option>
            </select>
            <label for="auth">Authorized to work?</label>
            <fieldset>
              <legend>Authorized to work?</legend>
              <label><input type="radio" name="work_auth" value="Yes" required /> Yes</label>
              <label><input type="radio" name="work_auth" value="No" /> No</label>
            </fieldset>
            <label for="city">City</label>
            <input id="city" role="combobox" aria-autocomplete="list" name="city" required />
            <ul role="listbox" id="city-options" hidden>
              <li role="option">Bengaluru</li>
              <li role="option">Mumbai</li>
            </ul>
            <label><input type="checkbox" name="consent" required /> I agree to the terms</label>
            <label for="resume">Resume</label>
            <input id="resume" name="resume" type="file" required />
            <label for="custom">Favorite color?</label>
            <input id="custom" name="favorite_color" required />
            <button type="submit">Submit Application</button>
          </form>
          <footer>Sign in to employer portal</footer>
          <script>
            const city = document.getElementById('city');
            const options = document.getElementById('city-options');
            city.addEventListener('focus', () => { options.hidden = false; });
            city.addEventListener('input', () => { options.hidden = false; });
            options.querySelectorAll('[role=option]').forEach((opt) => {
              opt.addEventListener('click', () => {
                city.value = opt.textContent;
                options.hidden = true;
              });
            });
            document.getElementById('application-form').addEventListener('submit', (event) => {
              event.preventDefault();
              const missing = [];
              for (const el of event.target.querySelectorAll('[required]')) {
                if (el.type === 'radio') {
                  const group = event.target.querySelectorAll('input[name="' + el.name + '"]');
                  if (![...group].some((x) => x.checked)) missing.push(el.name);
                } else if (el.type === 'checkbox') {
                  if (!el.checked) missing.push(el.name);
                } else if (el.type === 'file') {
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
              window.location.href = '/thanks?application_id=APP-123';
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/complete') {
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
              <li role="option">Mumbai</li>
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
            city.addEventListener('input', () => {});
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
              window.location.href = '/thanks?application_id=APP-999';
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/thanks') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <div data-testid="application-confirmation">Thank you for applying. Your application has been submitted.</div>
        </body></html>`);
        return;
      }

      if (url.pathname === '/login-gate') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <h1>Sign in to continue</h1>
          <form id="login" action="/login" method="post">
            <label>Email <input type="email" name="email" autocomplete="username" /></label>
            <label>Password <input type="password" name="password" /></label>
            <button type="submit">Log in</button>
          </form>
        </body></html>`);
        return;
      }

      if (url.pathname === '/captcha') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <form id="application-form">
            <div class="g-recaptcha" data-sitekey="test" style="width:100px;height:40px">captcha</div>
            <input name="first_name" required />
            <button type="submit">Submit</button>
          </form>
        </body></html>`);
        return;
      }

      if (url.pathname === '/mfa') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <h1>Two-factor authentication</h1>
          <p>Enter the verification code from your authenticator app</p>
          <input name="otp" autocomplete="one-time-code" />
        </body></html>`);
        return;
      }

      if (url.pathname === '/validation') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <form id="application-form">
            <label for="first">First Name</label>
            <input id="first" name="first_name" required />
            <label for="email">Email</label>
            <input id="email" name="email" type="email" required />
            <button type="submit">Submit Application</button>
          </form>
          <script>
            document.querySelector('form').addEventListener('submit', (event) => {
              event.preventDefault();
              const alert = document.createElement('div');
              alert.setAttribute('role', 'alert');
              alert.className = 'validation-error';
              alert.textContent = 'Email domain is not accepted';
              document.body.prepend(alert);
            });
          </script>
        </body></html>`);
        return;
      }

      if (url.pathname === '/no-confirm') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body>
          <form id="application-form">
            <label for="first">First Name</label>
            <input id="first" name="first_name" required />
            <label for="email">Email</label>
            <input id="email" name="email" type="email" required />
            <button type="submit">Submit Application</button>
          </form>
          <script>
            document.querySelector('form').addEventListener('submit', (event) => {
              event.preventDefault();
              document.body.innerHTML = '<p>Processing...</p>';
            });
          </script>
        </body></html>`);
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

  async function runAgainst(path: string, payloadOverrides: Partial<BrowserAutoSubmitRequest> = {}) {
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

  it('does not treat header/footer Sign in as login_required', async () => {
    const result = await runAgainst('/sign-in-nav');
    expect(result.failure_reason).not.toBe('login_required');
    expect(result.status).toBe('needs_review');
    expect(result.failure_reason).toBe('missing_required_answer');
  }, 60_000);

  it('detects a genuine auth-gated login form as login_required', async () => {
    const result = await runAgainst('/login-gate');
    expect(result).toMatchObject({
      status: 'manual_action_required',
      submitted: false,
      confirmed: false,
      failure_reason: 'login_required',
    });
  }, 60_000);

  it('returns manual_action_required for CAPTCHA', async () => {
    const result = await runAgainst('/captcha');
    expect(result).toMatchObject({
      status: 'manual_action_required',
      failure_reason: 'captcha_or_antibot',
    });
  }, 60_000);

  it('returns manual_action_required for MFA', async () => {
    const result = await runAgainst('/mfa');
    expect(result).toMatchObject({
      status: 'manual_action_required',
      failure_reason: 'mfa_required',
    });
  }, 60_000);

  it('collects unresolved required employer questions including country when missing', async () => {
    const result = await runAgainst('/sign-in-nav', {
      student: {
        full_name: 'Asha Rao',
        email: 'asha@example.com',
        country: null,
        location: 'Bengaluru',
        resume_url: resumeUrl,
      },
      answer_bank: {
        work_authorization: 'Yes',
      },
      resume_url: resumeUrl,
    });
    expect(result.status).toBe('needs_review');
    expect(result.failure_reason).toBe('missing_required_answer');
  }, 60_000);

  it('rejects placeholder resume URLs for required uploads', async () => {
    const result = await runAgainst('/complete', {
      resume_url: 'https://example.com/test-student-resume.pdf',
      student: {
        full_name: 'Asha Rao',
        email: 'asha@example.com',
        country: 'India',
        location: 'Bengaluru',
        resume_url: 'https://example.com/test-student-resume.pdf',
      },
    });
    expect(result.status).toBe('needs_review');
    expect(result.submitted).toBe(false);
    expect(
      result.failure_reason === 'missing_required_answer' ||
        result.failure_reason === 'missing_required_resume',
    ).toBe(true);
  }, 60_000);

  it('fills supported fields, uploads resume, and confirms submission', async () => {
    const result = await runAgainst('/complete');
    expect(result).toMatchObject({
      status: 'submitted',
      submitted: true,
      confirmed: true,
    });
    expect(result.external_application_id).toBe('APP-999');
  }, 90_000);

  it('returns needs_review when validation errors appear after submit', async () => {
    const result = await runAgainst('/validation');
    expect(result).toMatchObject({
      status: 'needs_review',
      submitted: false,
      confirmed: false,
      failure_reason: 'validation_errors_after_submit',
    });
  }, 60_000);

  it('does not mark submitted without positive confirmation', async () => {
    const result = await runAgainst('/no-confirm');
    expect(result).toMatchObject({
      status: 'needs_review',
      submitted: false,
      confirmed: false,
      failure_reason: 'confirmation_not_detected',
    });
  }, 60_000);
});
