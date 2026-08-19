import type { ElementHandle, Frame, Locator, Page } from 'playwright-core';

import type { Logger } from '../utils/logger';
import { createLogger } from '../utils/logger';
import { detectAts, type DetectedAts } from './browser-ats';
import {
  CONFIRMATION_PATTERNS,
  answerMatchesChoice,
  fullNameParts,
  isConsentCheckbox,
  isPlaceholderResumeUrl,
  matchAnswer,
  mimeTypeFromFilename,
  stringValue,
  yesNoValue,
} from './browser-form-answers';
import type {
  BrowserExecutor,
  BrowserExecutorResult,
} from './browser-auto-submit.service';

/**
 * Shared structural surface for Page and Frame so fill/submit/validation
 * work whether the application UI is on the original tab, a popup, or iframe.
 */
export type FormTarget = Pick<
  Page,
  'locator' | 'evaluate' | 'getByRole' | 'waitForTimeout'
> & {
  url(): string;
};

export type FormOpenStrategy =
  | 'already_visible'
  | 'same_page'
  | 'navigation'
  | 'popup'
  | 'iframe'
  | 'greenhouse_link';

export type FormOpenResult =
  | {
      ok: true;
      target: FormTarget;
      strategy: FormOpenStrategy;
      page: Page;
    }
  | {
      ok: false;
      reason: string;
    };

export interface PlaywrightBrowserExecutorOptions {
  enabled: boolean;
  dryRun: boolean;
  executablePath?: string;
  timeoutMs: number;
  logger?: Logger;
}

interface EvaluatedFormElement {
  id?: string;
  tagName: string;
  type?: string;
  ownerDocument: {
    getElementById(id: string): { textContent: string | null } | null;
    querySelectorAll(selector: string): ArrayLike<{
      getAttribute(name: string): string | null;
      textContent: string | null;
    }>;
  };
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  closest(selector: string): {
    querySelector(selector: string): { textContent: string | null } | null;
    textContent: string | null;
  } | null;
}

interface ControlMeta {
  tag: string;
  type: string;
  name: string;
  placeholder: string;
  required: boolean;
  role: string;
  ariaAutocomplete: string;
  ariaExpanded: string;
  ariaHasPopup: string;
  value: string;
  text: string;
}

interface ResumeFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

interface FieldDiagnostic {
  tag: string;
  type: string;
  name: string;
  required: boolean;
  role: string;
  text: string;
}

interface FillFormResult {
  canSubmit: boolean;
  reason: string | null;
  manual?: boolean;
  fieldsDiscovered: FieldDiagnostic[];
  fieldsFilled: FieldDiagnostic[];
  unresolvedRequiredFields: FieldDiagnostic[];
  resumeUploadResult: string;
}

interface BrowserAttemptDiagnostics {
  application_key: string;
  source_platform: string | null;
  job_url: string;
  final_page_url: string;
  detected_ats: DetectedAts;
  detected_blocker: string | null;
  form_open_strategy: FormOpenStrategy | null;
  form_open_result: string;
  field_count: number;
  filled_field_count: number;
  unresolved_required_fields: string[];
  resume_upload_result: string;
  submit_control_found: boolean;
  submit_click_result: string;
  validation_errors: string[];
  confirmation_evidence: string | null;
  final_executor_status: string | null;
  failure_reason: string | null;
}

const APPLICATION_FORM_CONTAINERS = [
  '#application-form',
  'form#application-form',
  'form[id*="application" i]',
  'form[class*="application" i]',
  'form[action*="application" i]',
  '[data-testid="application-form"]',
  '[data-testid*="application-form"]',
  '[data-qa="application-form"]',
  '.ashby-application-form',
  '[data-ashby-application]',
  '#ashby-application-form',
  '#grnhse_app',
  '#grnhse_iframe',
  '.greenhouse-application-form',
].join(', ');

const APPLICATION_CONTROL_HINTS = [
  'input[type="file"]',
  'input[name*="first" i]',
  'input[name*="last" i]',
  'input[name*="full_name" i]',
  'input[name*="email" i]',
  'input[autocomplete="email"]',
  'input[type="email"]',
  'textarea[name*="cover" i]',
  'input[name*="resume" i]',
  'input[name*="phone" i]',
].join(', ');

const APPLY_NAME_RE = /^(apply now|apply for this job|apply)$/i;

function readControlMeta(inputEl: EvaluatedFormElement): ControlMeta {
  const id = inputEl.id;
  const labels = Array.from(inputEl.ownerDocument.querySelectorAll('label'));
  const label = id
    ? labels.find((candidate) => candidate.getAttribute('for') === id)?.textContent
    : '';
  const wrappedLabel = inputEl.closest('label')?.textContent || '';
  const aria = inputEl.getAttribute('aria-label') || '';
  const labelledBy = inputEl.getAttribute('aria-labelledby') || '';
  const labelledByText = labelledBy
    .split(/\s+/)
    .map((refId) => inputEl.ownerDocument.getElementById(refId)?.textContent || '')
    .join(' ');
  const name = inputEl.getAttribute('name') || '';
  const placeholder = inputEl.getAttribute('placeholder') || '';
  const role = inputEl.getAttribute('role') || '';
  const ariaAutocomplete = inputEl.getAttribute('aria-autocomplete') || '';
  const ariaExpanded = inputEl.getAttribute('aria-expanded') || '';
  const ariaHasPopup = inputEl.getAttribute('aria-haspopup') || '';
  const fieldset = inputEl.closest('fieldset');
  const legend = fieldset?.querySelector('legend')?.textContent || '';
  const nearby =
    inputEl.closest(
      [
        '[data-testid*="question"]',
        '[data-qa*="question"]',
        '[class*="question"]',
        '[class*="form-group"]',
        '[class*="field-wrapper"]',
        '[class*="application-field"]',
      ].join(', '),
    )?.textContent || '';
  const value = inputEl.getAttribute('value') || '';
  // Prefer precise labels over broad nearby page text so one field does not
  // inherit unrelated questions from a large container.
  const precise = [legend, label, wrappedLabel, aria, labelledByText, name, placeholder, value]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const rawText = (precise || nearby).slice(0, 500);

  return {
    tag: inputEl.tagName.toLowerCase(),
    type: inputEl.type || '',
    name,
    placeholder,
    role,
    ariaAutocomplete,
    ariaExpanded,
    ariaHasPopup,
    value,
    required:
      inputEl.hasAttribute('required') ||
      inputEl.getAttribute('aria-required') === 'true',
    text: rawText.slice(0, 500).toLowerCase(),
  };
}

export class PlaywrightBrowserExecutor implements BrowserExecutor {
  private readonly logger: Logger;

  constructor(private readonly options: PlaywrightBrowserExecutorOptions) {
    this.logger = options.logger ?? createLogger('info', false);
  }

  async submit(
    input: Parameters<BrowserExecutor['submit']>[0],
  ): Promise<BrowserExecutorResult> {
    if (!this.options.enabled) {
      return {
        status: 'needs_review',
        submitted: false,
        confirmed: false,
        failure_reason: 'browser_executor_not_enabled',
      };
    }

    if (this.options.dryRun) {
      return {
        status: 'needs_review',
        submitted: false,
        confirmed: false,
        failure_reason: 'browser_executor_dry_run',
      };
    }

    if (!this.options.executablePath) {
      return {
        status: 'needs_review',
        submitted: false,
        confirmed: false,
        failure_reason: 'missing_chrome_executable_path',
      };
    }

    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({
      executablePath: this.options.executablePath,
      headless: true,
    });

    try {
      const page = await browser.newPage();
      let activePage = page;
      page.setDefaultTimeout(this.options.timeoutMs);

      const diagnostics: BrowserAttemptDiagnostics = {
        application_key: input.payload.application_key,
        source_platform:
          input.job.source_platform ?? input.payload.job.source_platform ?? null,
        job_url: input.targetUrl,
        final_page_url: input.targetUrl,
        detected_ats: detectAts(input.targetUrl),
        detected_blocker: null,
        form_open_strategy: null,
        form_open_result: 'not_attempted',
        field_count: 0,
        filled_field_count: 0,
        unresolved_required_fields: [],
        resume_upload_result: 'not_attempted',
        submit_control_found: false,
        submit_click_result: 'not_attempted',
        validation_errors: [],
        confirmation_evidence: null,
        final_executor_status: null,
        failure_reason: null,
      };

      const finish = async (
        result: BrowserExecutorResult,
      ): Promise<BrowserExecutorResult> => {
        diagnostics.final_page_url = activePage.url();
        diagnostics.final_executor_status = result.status;
        diagnostics.failure_reason = result.failure_reason ?? null;
        this.logger.info(
          { event: 'browser_auto_submit_diagnostics', ...diagnostics },
          'browser auto-submit attempt diagnostics',
        );
        return result;
      };

      this.logger.info(
        {
          event: 'browser_auto_submit_open',
          application_key: input.payload.application_key,
          job_url: input.targetUrl,
          detected_ats: diagnostics.detected_ats,
        },
        'opening application url',
      );

      await page.goto(input.targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: this.options.timeoutMs,
      });
      await page.waitForTimeout(1500);

      const pageEvidence = await page.content().catch(() => '');
      diagnostics.detected_ats = detectAts(page.url(), pageEvidence);

      const blocker = await this.detectBlocker(page);
      if (blocker) {
        diagnostics.detected_blocker = blocker;
        return finish({
          status: 'manual_action_required',
          submitted: false,
          confirmed: false,
          failure_reason: blocker,
        });
      }

      const opened = await this.openApplicationForm(page, diagnostics.detected_ats);
      if (!opened.ok) {
        diagnostics.form_open_result = opened.reason;
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: opened.reason,
        });
      }

      const formPage = opened.page;
      activePage = formPage;
      const target = opened.target;
      diagnostics.form_open_strategy = opened.strategy;
      diagnostics.form_open_result = opened.strategy;
      diagnostics.detected_ats = detectAts(
        formPage.url(),
        await formPage.content().catch(() => ''),
      );

      const openedBlocker = await this.detectBlocker(target);
      if (openedBlocker) {
        diagnostics.detected_blocker = openedBlocker;
        return finish({
          status: 'manual_action_required',
          submitted: false,
          confirmed: false,
          failure_reason: openedBlocker,
        });
      }

      const filled = await this.fillForm(target, formPage, input);
      diagnostics.field_count = filled.fieldsDiscovered.length;
      diagnostics.filled_field_count = filled.fieldsFilled.length;
      diagnostics.unresolved_required_fields = filled.unresolvedRequiredFields.map(
        (field) => field.text || field.name || field.type,
      );
      diagnostics.resume_upload_result = filled.resumeUploadResult;

      if (!filled.canSubmit) {
        return finish({
          status: filled.manual ? 'manual_action_required' : 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: filled.reason,
        });
      }

      const submit = await this.findSubmitButton(target);
      if (!submit) {
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: 'submit_button_not_found',
        });
      }

      diagnostics.submit_control_found = true;

      try {
        await submit.click({ timeout: this.options.timeoutMs });
        diagnostics.submit_click_result = 'clicked';
      } catch (error) {
        diagnostics.submit_click_result = 'click_failed';
        this.logger.warn(
          {
            event: 'browser_auto_submit_click_failed',
            application_key: input.payload.application_key,
            error: error instanceof Error ? error.message : String(error),
          },
          'submit click failed',
        );
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: 'submit_click_failed',
        });
      }

      await Promise.race([
        formPage.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined),
        formPage.waitForTimeout(3000),
      ]);
      await formPage.waitForTimeout(1500);

      const postSubmitBlocker = await this.detectBlocker(target);
      if (postSubmitBlocker) {
        diagnostics.detected_blocker = postSubmitBlocker;
        return finish({
          status: 'manual_action_required',
          submitted: false,
          confirmed: false,
          failure_reason: postSubmitBlocker,
        });
      }

      const validationErrors = await this.detectValidationErrors(target);
      diagnostics.validation_errors = validationErrors;
      if (validationErrors.length > 0) {
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: 'validation_errors_after_submit',
        });
      }

      const confirmed = await this.detectConfirmation(target, formPage);
      diagnostics.confirmation_evidence = confirmed;
      if (!confirmed) {
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: 'confirmation_not_detected',
        });
      }

      return finish({
        status: 'submitted',
        submitted: true,
        confirmed: true,
        external_application_id: await this.extractApplicationId(formPage, target),
        evidence: confirmed,
      });
    } finally {
      await browser.close();
    }
  }

  private async openApplicationForm(
    page: Page,
    ats: DetectedAts,
  ): Promise<FormOpenResult> {
    const immediate = await this.resolveFormTarget(page, page);
    if (immediate) {
      return { ok: true, target: immediate.target, strategy: 'already_visible', page: immediate.page };
    }

    const greenhouseFollow = await this.followGreenhouseExposedLink(page);
    if (greenhouseFollow) return greenhouseFollow;

    const apply = await this.findApplyAction(page);
    if (!apply) {
      const late = await this.waitForFormTarget(page, page, 2_500);
      if (late) {
        return { ok: true, target: late.target, strategy: late.strategy, page: late.page };
      }
      return { ok: false, reason: 'application_form_not_found' };
    }

    const beforeUrl = page.url();
    const popupPromise = page
      .context()
      .waitForEvent('page', { timeout: Math.min(this.options.timeoutMs, 8_000) })
      .catch(() => null);

    try {
      await apply.click({ timeout: this.options.timeoutMs });
    } catch (error) {
      this.logger.warn(
        {
          event: 'browser_auto_submit_apply_click_failed',
          error: error instanceof Error ? error.message : String(error),
        },
        'apply action click failed',
      );
      return { ok: false, reason: 'application_form_not_found' };
    }

    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => undefined);
      await popup.waitForTimeout(500);
      const popupTarget = await this.waitForFormTarget(popup, popup, 6_000);
      if (popupTarget) {
        return { ok: true, target: popupTarget.target, strategy: 'popup', page: popupTarget.page };
      }
    }

    await Promise.race([
      page.waitForLoadState('domcontentloaded', { timeout: 5_000 }).catch(() => undefined),
      page.waitForTimeout(800),
    ]);

    const afterClick = await this.waitForFormTarget(page, page, 8_000);
    if (afterClick) {
      const navigated = page.url() !== beforeUrl;
      const strategy: FormOpenStrategy =
        afterClick.strategy === 'iframe'
          ? 'iframe'
          : navigated
            ? 'navigation'
            : 'same_page';
      return { ok: true, target: afterClick.target, strategy, page: afterClick.page };
    }

    if (ats === 'greenhouse') {
      const retryGh = await this.followGreenhouseExposedLink(page);
      if (retryGh) return retryGh;
    }

    return { ok: false, reason: 'application_form_not_found' };
  }

  private async followGreenhouseExposedLink(page: Page): Promise<FormOpenResult | null> {
    const iframe = page.locator('iframe[src*="greenhouse"], iframe[id*="grnhse"], iframe[name*="grnhse"]').first();
    if ((await iframe.count().catch(() => 0)) > 0) {
      const handle = await iframe.elementHandle().catch(() => null);
      const frame = handle ? await handle.contentFrame().catch(() => null) : null;
      if (frame && (await this.hasFormEvidence(frame))) {
        return { ok: true, target: frame, strategy: 'iframe', page };
      }
    }

    const link = page
      .locator(
        [
          'a[href*="greenhouse.io"]',
          'a[href*="boards.greenhouse"]',
          'a[href*="grnhse"]',
          'a[data-mapped="apply"]',
        ].join(', '),
      )
      .first();
    if ((await link.count().catch(() => 0)) === 0) return null;
    if (!(await link.isVisible().catch(() => false))) return null;

    const href = await link.getAttribute('href').catch(() => null);
    const popupPromise = page
      .context()
      .waitForEvent('page', { timeout: 8_000 })
      .catch(() => null);
    try {
      await link.click({ timeout: this.options.timeoutMs });
    } catch {
      if (href) {
        try {
          await page.goto(new URL(href, page.url()).toString(), {
            waitUntil: 'domcontentloaded',
            timeout: this.options.timeoutMs,
          });
        } catch {
          return null;
        }
      } else {
        return null;
      }
    }

    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => undefined);
      const found = await this.waitForFormTarget(popup, popup, 6_000);
      if (found) return { ok: true, target: found.target, strategy: 'popup', page: found.page };
    }

    const found = await this.waitForFormTarget(page, page, 6_000);
    if (found) {
      return {
        ok: true,
        target: found.target,
        strategy: found.strategy === 'iframe' ? 'iframe' : 'greenhouse_link',
        page: found.page,
      };
    }
    return null;
  }

  private async findApplyAction(page: Page): Promise<Locator | null> {
    const roles: Array<'button' | 'link'> = ['button', 'link'];
    for (const role of roles) {
      const exact = page.getByRole(role, { name: APPLY_NAME_RE }).first();
      if ((await exact.count().catch(() => 0)) > 0 && (await exact.isVisible().catch(() => false))) {
        return exact;
      }
    }

    const fallback = page
      .locator('a, button, [role="button"]')
      .filter({ hasText: /^(apply now|apply for this job|apply)$/i })
      .first();
    if ((await fallback.count().catch(() => 0)) > 0 && (await fallback.isVisible().catch(() => false))) {
      return fallback;
    }
    return null;
  }

  private async waitForFormTarget(
    page: Page,
    root: Page,
    timeoutMs: number,
  ): Promise<{ target: FormTarget; strategy: FormOpenStrategy; page: Page } | null> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const resolved = await this.resolveFormTarget(page, root);
      if (resolved) return resolved;
      await page.waitForTimeout(250);
    }
    return this.resolveFormTarget(page, root);
  }

  private async resolveFormTarget(
    page: Page,
    root: Page,
  ): Promise<{ target: FormTarget; strategy: FormOpenStrategy; page: Page } | null> {
    if (await this.hasFormEvidence(root)) {
      return { target: root, strategy: 'already_visible', page: root };
    }

    for (const frame of root.frames()) {
      if (frame === root.mainFrame()) continue;
      if (await this.hasFormEvidence(frame)) {
        return { target: frame, strategy: 'iframe', page: root };
      }
    }

    if (page !== root && (await this.hasFormEvidence(page))) {
      return { target: page, strategy: 'already_visible', page };
    }

    return null;
  }

  private async hasFormEvidence(target: FormTarget): Promise<boolean> {
    const container = target.locator(APPLICATION_FORM_CONTAINERS).first();
    const containerVisible = (await container.count().catch(() => 0)) > 0
      && (await container.isVisible().catch(() => false));

    const hinted = target.locator(APPLICATION_CONTROL_HINTS);
    let hintedVisible = 0;
    const hintedCount = Math.min(await hinted.count().catch(() => 0), 12);
    for (let i = 0; i < hintedCount; i += 1) {
      if (await hinted.nth(i).isVisible().catch(() => false)) hintedVisible += 1;
    }

    if (containerVisible && hintedVisible > 0) return true;
    if (hintedVisible >= 2) return true;

    const file = target.locator('input[type="file"]').first();
    if ((await file.count().catch(() => 0)) > 0 && (await file.isVisible().catch(() => false))) {
      return true;
    }

    return false;
  }

  private owningPage(target: FormTarget, fallback: Page): Page {
    if ('page' in target && typeof (target as Frame).page === 'function') {
      return (target as Frame).page();
    }
    return fallback;
  }

  private async fillForm(
    target: FormTarget,
    page: Page,
    input: Parameters<BrowserExecutor['submit']>[0],
  ): Promise<FillFormResult> {
    const names = fullNameParts(input.student.full_name);
    const answerBank = input.payload.answer_bank as Record<string, unknown>;
    const payloadStudent = (input.payload.student ?? {}) as Record<string, unknown>;

    const answers: Record<string, string | null> = {
      full_name: input.student.full_name,
      first_name: names.first,
      last_name: names.last,
      email: input.student.email,
      phone: stringValue(
        payloadStudent.whatsapp_number ??
          payloadStudent.phone ??
          answerBank.whatsapp_number ??
          answerBank.phone ??
          input.student.whatsapp_number,
      ),
      whatsapp_number: stringValue(
        payloadStudent.whatsapp_number ??
          answerBank.whatsapp_number ??
          input.student.whatsapp_number,
      ),
      linkedin: stringValue(payloadStudent.linkedin_url ?? answerBank.linkedin),
      github: stringValue(payloadStudent.github_url ?? answerBank.github),
      portfolio: stringValue(payloadStudent.portfolio_url ?? answerBank.portfolio),
      location: stringValue(
        payloadStudent.location ?? answerBank.current_city ?? answerBank.location,
      ),
      city: stringValue(
        payloadStudent.location ?? answerBank.current_city ?? answerBank.city,
      ),
      country: stringValue(
        payloadStudent.country ?? answerBank.country,
      ),
      address: stringValue(payloadStudent.address ?? answerBank.address),
      university: stringValue(
        payloadStudent.university ?? answerBank.university ?? answerBank.college,
      ),
      college: stringValue(
        payloadStudent.university ?? answerBank.college ?? answerBank.university,
      ),
      degree: stringValue(
        payloadStudent.degree ?? answerBank.degree ?? input.student.education,
      ),
      graduation_year: stringValue(
        payloadStudent.graduation_year ?? answerBank.graduation_year,
      ),
      experience: stringValue(
        payloadStudent.experience ?? answerBank.experience ?? input.student.experience,
      ),
      skills: (input.student.skills ?? []).join(', ') || null,
      work_authorization:
        yesNoValue(answerBank.work_authorization) ??
        stringValue(answerBank.work_authorization),
      sponsorship: yesNoValue(answerBank.visa_sponsorship_required),
      visa_sponsorship_required: yesNoValue(answerBank.visa_sponsorship_required),
      relocation: yesNoValue(answerBank.willing_to_relocate),
      willing_to_relocate: yesNoValue(answerBank.willing_to_relocate),
      notice_period: stringValue(answerBank.notice_period),
      salary_expectation: stringValue(answerBank.salary_expectation),
    };

    const fieldsDiscovered: FieldDiagnostic[] = [];
    const fieldsFilled: FieldDiagnostic[] = [];
    const missingRequired: ControlMeta[] = [];

    const resumeUrl = stringValue(
      input.payload.resume_url ?? payloadStudent.resume_url,
    );
    let resumeFile: ResumeFile | null = null;
    let resumeUploadResult = resumeUrl ? 'download_pending' : 'not_provided';

    if (resumeUrl) {
      resumeFile = await this.downloadResume(resumeUrl);
      if (resumeFile) {
        resumeUploadResult = 'downloaded';
      } else if (isPlaceholderResumeUrl(resumeUrl)) {
        resumeUploadResult = 'placeholder_rejected';
      } else {
        resumeUploadResult = 'download_failed';
      }
      if (!resumeFile) {
        this.logger.warn(
          {
            event: 'browser_auto_submit_resume_download_failed',
            application_key: input.payload.application_key,
            resume_upload_result: resumeUploadResult,
          },
          'resume download failed',
        );
      }
    }

    const controls = await target
      .locator(
        [
          'input',
          'textarea',
          'select',
          '[role="combobox"]',
          '[role="listbox"]',
          '[contenteditable="true"]',
          '[aria-haspopup="listbox"]',
        ].join(', '),
      )
      .elementHandles();

    for (const control of controls) {
      const visible = await control.isVisible().catch(() => true);
      if (!visible) continue;

      const meta = await control.evaluate(readControlMeta);
      if (['hidden', 'submit', 'button'].includes(meta.type)) continue;

      const diagnostic = this.toFieldDiagnostic(meta);
      fieldsDiscovered.push(diagnostic);

      if (/captcha|recaptcha|hcaptcha|turnstile/.test(meta.text)) {
        return {
          canSubmit: false,
          manual: true,
          reason: 'captcha_or_antibot',
          fieldsDiscovered,
          fieldsFilled,
          unresolvedRequiredFields: [],
          resumeUploadResult,
        };
      }

      if (meta.type === 'file') {
        if (!resumeFile) {
          if (meta.required) {
            missingRequired.push(meta);
            resumeUploadResult = 'missing_required_resume';
          }
          continue;
        }

        try {
          await control.setInputFiles({
            name: resumeFile.name,
            mimeType: resumeFile.mimeType,
            buffer: resumeFile.buffer,
          });
          resumeUploadResult = 'uploaded';
          fieldsFilled.push(diagnostic);
        } catch (error) {
          this.logger.warn(
            {
              event: 'browser_auto_submit_resume_upload_failed',
              application_key: input.payload.application_key,
              error: error instanceof Error ? error.message : String(error),
            },
            'resume upload failed',
          );
          if (meta.required) {
            missingRequired.push(meta);
            resumeUploadResult = 'upload_failed';
          }
        }
        continue;
      }

      /*
       * Consent checkboxes are handled from field semantics, not answer-bank
       * values. Process them before the missing-answer check.
       */
      if (meta.type === 'checkbox') {
        if (isConsentCheckbox(meta.text)) {
          await control.check();
          fieldsFilled.push(diagnostic);
        } else if (meta.required) {
          missingRequired.push(meta);
        }
        continue;
      }

      const answer = matchAnswer(meta.text, answers);
      if (!answer) {
        if (meta.required) missingRequired.push(meta);
        continue;
      }

      try {
        if (meta.tag === 'select') {
          const selected = await this.fillNativeSelect(control, answer);
          if (selected) {
            fieldsFilled.push(diagnostic);
          } else if (meta.required) {
            missingRequired.push(meta);
          }
          continue;
        }

        if (meta.type === 'radio') {
          const radioValue = (await control.getAttribute('value')) ?? '';
          const combined = `${meta.text} ${radioValue}`.toLowerCase();
          if (answerMatchesChoice(answer, combined)) {
            await control.check();
            fieldsFilled.push(diagnostic);
          } else if (meta.required) {
            // Required radios are validated again after the pass via
            // collectUnresolvedRequiredFields once a sibling may be checked.
          }
          continue;
        }

        if (
          meta.role === 'combobox' ||
          meta.role === 'listbox' ||
          meta.ariaAutocomplete === 'list' ||
          meta.ariaHasPopup === 'listbox'
        ) {
          const handled = await this.fillCombobox(target, page, control, answer);
          if (handled) {
            fieldsFilled.push(diagnostic);
          } else if (meta.required) {
            missingRequired.push(meta);
          }
          continue;
        }

        await control.fill(answer);
        fieldsFilled.push(diagnostic);
      } catch (error) {
        this.logger.warn(
          {
            event: 'browser_auto_submit_field_fill_failed',
            application_key: input.payload.application_key,
            field: meta.text.slice(0, 120),
            error: error instanceof Error ? error.message : String(error),
          },
          'field fill failed',
        );
        if (meta.required) missingRequired.push(meta);
      }
    }

    if (missingRequired.length > 0) {
      const uniqueMissing = this.uniqueControls(missingRequired);
      this.logger.info(
        {
          event: 'browser_auto_submit_missing_required',
          application_key: input.payload.application_key,
          unresolved_required_fields: uniqueMissing.map(
            (field) => field.text || field.name || field.placeholder,
          ),
          available_answer_keys: Object.keys(answers).filter(
            (key) => answers[key] !== null && answers[key] !== '',
          ),
        },
        'missing required answers',
      );

      return {
        canSubmit: false,
        reason: this.resumeFailureReason(uniqueMissing, resumeUploadResult) ?? 'missing_required_answer',
        fieldsDiscovered,
        fieldsFilled,
        unresolvedRequiredFields: uniqueMissing.map((field) =>
          this.toFieldDiagnostic(field),
        ),
        resumeUploadResult,
      };
    }

    const stillUnresolved = await this.collectUnresolvedRequiredFields(target);
    if (stillUnresolved.length > 0) {
      return {
        canSubmit: false,
        reason: this.resumeFailureReason(stillUnresolved, resumeUploadResult) ?? 'missing_required_answer',
        fieldsDiscovered,
        fieldsFilled,
        unresolvedRequiredFields: stillUnresolved.map((field) =>
          this.toFieldDiagnostic(field),
        ),
        resumeUploadResult,
      };
    }

    return {
      canSubmit: true,
      reason: null,
      fieldsDiscovered,
      fieldsFilled,
      unresolvedRequiredFields: [],
      resumeUploadResult,
    };
  }

  private resumeFailureReason(
    unresolved: ControlMeta[],
    resumeUploadResult: string,
  ): string | null {
    const requiredFile = unresolved.some((field) => field.type === 'file');
    if (!requiredFile) return null;
    if (
      resumeUploadResult === 'download_failed' ||
      resumeUploadResult === 'placeholder_rejected'
    ) {
      return 'resume_download_failed';
    }
    if (resumeUploadResult === 'upload_failed') {
      return 'resume_upload_failed';
    }
    if (resumeUploadResult === 'missing_required_resume') {
      return 'resume_download_failed';
    }
    return null;
  }

  private toFieldDiagnostic(field: ControlMeta): FieldDiagnostic {
    return {
      tag: field.tag,
      type: field.type,
      name: field.name,
      required: field.required,
      role: field.role,
      text: field.text,
    };
  }

  private uniqueControls(fields: ControlMeta[]): ControlMeta[] {
    return fields.filter(
      (current, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.text === current.text &&
            candidate.type === current.type &&
            candidate.name === current.name,
        ) === index,
    );
  }

  private async fillNativeSelect(
    control: ElementHandle,
    answer: string,
  ): Promise<boolean> {
    const byLabel = await control
      .selectOption({ label: answer })
      .catch(() => [] as string[]);
    if (byLabel.length > 0) return true;

    const byValue = await control
      .selectOption({ value: answer })
      .catch(() => [] as string[]);
    if (byValue.length > 0) return true;

    const options = await control.evaluate((element) => {
      const select = element as unknown as {
        options: ArrayLike<{ label: string; value: string; text: string }>;
      };
      return Array.from(select.options).map((option) => ({
        label: option.label || option.text || '',
        value: option.value || '',
      }));
    });

    const normalizedAnswer = answer.trim().toLowerCase();
    const match = options.find((option) => {
      const label = option.label.trim().toLowerCase();
      const value = option.value.trim().toLowerCase();
      return (
        label === normalizedAnswer ||
        value === normalizedAnswer ||
        label.includes(normalizedAnswer) ||
        normalizedAnswer.includes(label)
      );
    });

    if (!match) return false;

    const selected = await control
      .selectOption(
        match.value
          ? { value: match.value }
          : { label: match.label },
      )
      .catch(() => [] as string[]);
    return selected.length > 0;
  }

  private async collectUnresolvedRequiredFields(
    target: FormTarget,
  ): Promise<ControlMeta[]> {
    const fields = await target
      .locator(
        [
          'input[required]',
          'textarea[required]',
          'select[required]',
          '[aria-required="true"]',
        ].join(', '),
      )
      .elementHandles();

    const unresolved: ControlMeta[] = [];

    for (const field of fields) {
      const visible = await field.isVisible().catch(() => true);
      if (!visible) continue;

      const meta = await field.evaluate(readControlMeta);
      if (['hidden', 'submit', 'button'].includes(meta.type)) continue;

      const hasValue = await field
        .evaluate((element) => {
          const typed = element as unknown as {
            value?: string;
            checked?: boolean;
            files?: { length: number };
            getAttribute(name: string): string | null;
            textContent?: string | null;
          };
          const type = (typed.getAttribute('type') || '').toLowerCase();
          if (type === 'radio' || type === 'checkbox') {
            return typed.checked === true;
          }
          if (type === 'file') {
            return (typed.files?.length ?? 0) > 0;
          }
          return Boolean((typed.value ?? typed.textContent ?? '').trim().length);
        })
        .catch(() => true);

      if (!hasValue) unresolved.push(meta);
    }

    return this.uniqueControls(unresolved);
  }

  private async fillCombobox(
    target: FormTarget,
    page: Page,
    control: ElementHandle,
    answer: string,
  ): Promise<boolean> {
    try {
      const owner = this.owningPage(target, page);
      await control.click();
      await control.fill('').catch(() => undefined);
      await control.fill(answer).catch(async () => {
        await owner.keyboard.type(answer, { delay: 20 });
      });
      await target.waitForTimeout(400);

      const exactOption = target.getByRole('option', { name: answer, exact: true }).first();
      if ((await exactOption.count()) > 0) {
        await exactOption.click();
        return true;
      }

      const fuzzyOption = target
        .getByRole('option', {
          name: new RegExp(this.escapeRegExp(answer), 'i'),
        })
        .first();
      if ((await fuzzyOption.count()) > 0) {
        await fuzzyOption.click();
        return true;
      }

      // If the control accepted typed text that exactly matches the answer,
      // treat that as a successful fill for simple ARIA comboboxes.
      const currentValue = await control
        .evaluate((element) => {
          const typed = element as unknown as { value?: string; textContent?: string | null };
          return (typed.value ?? typed.textContent ?? '').trim();
        })
        .catch(() => '');
      if (currentValue.toLowerCase() === answer.trim().toLowerCase()) {
        return true;
      }

      await owner.keyboard.press('Escape').catch(() => undefined);
      return false;
    } catch (error) {
      this.logger.warn(
        {
          event: 'browser_auto_submit_combobox_failed',
          error: error instanceof Error ? error.message : String(error),
        },
        'combobox fill failed',
      );
      return false;
    }
  }

  private async downloadResume(resumeUrl: string): Promise<ResumeFile | null> {
    try {
      if (isPlaceholderResumeUrl(resumeUrl)) {
        this.logger.warn(
          { event: 'browser_auto_submit_placeholder_resume' },
          'placeholder resume URL rejected',
        );
        return null;
      }

      const url = new URL(resumeUrl);
      const response = await fetch(resumeUrl);
      if (!response.ok) {
        this.logger.warn(
          {
            event: 'browser_auto_submit_resume_http_error',
            status: response.status,
          },
          'resume fetch returned error',
        );
        return null;
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength === 0) return null;

      let filename = decodeURIComponent(
        url.pathname.split('/').filter(Boolean).pop() ?? 'resume.pdf',
      );
      if (!/\.(pdf|doc|docx)$/i.test(filename)) {
        filename = 'resume.pdf';
      }

      const responseMime = response.headers.get('content-type')?.split(';')[0]?.trim();
      const mimeType =
        responseMime && responseMime !== 'text/html'
          ? responseMime
          : mimeTypeFromFilename(filename);

      return {
        name: filename,
        mimeType,
        buffer: Buffer.from(arrayBuffer),
      };
    } catch (error) {
      this.logger.warn(
        {
          event: 'browser_auto_submit_resume_download_error',
          error: error instanceof Error ? error.message : String(error),
        },
        'resume download error',
      );
      return null;
    }
  }

  private async findSubmitButton(target: FormTarget): Promise<Locator | null> {
    const scoped = target.locator(
      [
        '#application-form',
        'form#application-form',
        'form[id*="application" i]',
        'form[class*="application" i]',
        '[data-testid="application-form"]',
        '[data-qa="application-form"]',
        '.ashby-application-form',
        '.greenhouse-application-form',
        'form',
      ].join(', '),
    ).first();

    const scopes: Array<FormTarget | Locator> = [];
    if ((await scoped.count().catch(() => 0)) > 0) scopes.push(scoped);
    scopes.push(target);

    for (const scope of scopes) {
      const candidates = [
        scope.getByRole('button', { name: /submit application/i }).first(),
        scope.getByRole('button', { name: /send application/i }).first(),
        scope.getByRole('button', { name: /complete application/i }).first(),
        scope.getByRole('button', { name: /^submit$/i }).first(),
        scope.locator('input[type="submit"]').first(),
      ];

      for (const candidate of candidates) {
        if ((await candidate.count()) > 0 && (await candidate.isVisible().catch(() => false))) {
          const label = ((await candidate.innerText().catch(() => '')) ||
            (await candidate.getAttribute('value').catch(() => '')) ||
            '').trim();
          if (/^apply(\s+now)?$/i.test(label)) continue;
          return candidate;
        }
      }
    }

    return null;
  }

  /**
   * Concrete application-blocking detection only.
   * Header/footer "Sign in" text alone must NOT trigger login_required.
   */
  private async detectBlocker(
    target: FormTarget,
  ): Promise<string | null> {
    // Stringify the browser function so TypeScript does not require DOM libs.
    const signal = await target
      .evaluate(`(() => {
        const bodyText = (document.body && document.body.innerText ? document.body.innerText : '').toLowerCase();
        const url = window.location.href.toLowerCase();

        function isVisible(el) {
          if (!el) return false;
          const style = window.getComputedStyle(el);
          return style.visibility !== 'hidden' && style.display !== 'none' && el.offsetParent !== null;
        }

        const captchaSelectors = [
          'iframe[src*="recaptcha"]',
          'iframe[src*="hcaptcha"]',
          'iframe[src*="turnstile"]',
          '.g-recaptcha',
          '#g-recaptcha',
          '[data-sitekey]',
          '.h-captcha',
          '[class*="captcha"]',
          '[id*="captcha"]'
        ];
        for (const selector of captchaSelectors) {
          const el = document.querySelector(selector);
          if (isVisible(el)) return 'captcha_or_antibot';
        }
        if (/verify you are human|are you a robot|complete the captcha/.test(bodyText)) {
          return 'captcha_or_antibot';
        }

        const mfaField = document.querySelector(
          'input[autocomplete="one-time-code"], input[name*="otp" i], input[id*="otp" i], input[name*="mfa" i], input[name*="totp" i]'
        );
        if (
          isVisible(mfaField) &&
          /verification code|one[- ]time|authenticator|two[- ]factor|2fa|mfa/.test(bodyText)
        ) {
          return 'mfa_required';
        }

        const passwordFields = Array.from(document.querySelectorAll('input[type="password"]')).filter(isVisible);
        const applicationMarkers = document.querySelectorAll([
          'input[type="file"]',
          'form[action*="application" i]',
          '[data-testid*="application"]',
          '#application-form',
          '.application--form',
          'input[name*="first_name" i]',
          'input[name*="full_name" i]',
          'textarea[name*="cover" i]'
        ].join(','));
        const hasApplicationForm = applicationMarkers.length > 0;
        const authUrl =
          /\\/(login|signin|sign-in|auth|sso|oauth|session)\\b/.test(url) ||
          /[?&](login|signin)=/.test(url);

        if (passwordFields.length > 0 && (!hasApplicationForm || authUrl)) {
          return 'login_required';
        }

        if (
          authUrl &&
          !hasApplicationForm &&
          document.querySelector(
            'input[type="email"], input[name*="email" i], input[autocomplete="username"]'
          )
        ) {
          return 'login_required';
        }

        const loginForm = document.querySelector(
          'form[action*="login" i], form[id*="login" i], form[class*="login" i], form[action*="signin" i]'
        );
        if (loginForm && passwordFields.length > 0 && !hasApplicationForm) {
          return 'login_required';
        }

        if (/assessment required|complete this assessment|take the test before applying/.test(bodyText)) {
          return 'assessment_required';
        }

        return null;
      })()`)
      .catch(() => null);

    return typeof signal === 'string' ? signal : null;
  }

  private async detectValidationErrors(
    target: FormTarget,
  ): Promise<string[]> {
    const selectors = [
      '[aria-invalid="true"]',
      '[role="alert"]',
      '.error',
      '.field-error',
      '.validation-error',
      '.input-error',
    ];

    const errors: string[] = [];
    for (const selector of selectors) {
      const locator = target.locator(selector);
      const count = await locator.count().catch(() => 0);
      const limit = Math.min(count, 20);
      for (let index = 0; index < limit; index += 1) {
        const text = await locator.nth(index).innerText().catch(() => '');
        const clean = text.trim();
        if (clean && !errors.includes(clean)) errors.push(clean);
      }
    }
    return errors.slice(0, 20);
  }

  private async detectConfirmation(
    target: FormTarget,
    page: Page,
  ): Promise<string | null> {
    await page.waitForTimeout(1000);

    const selectors = [
      '[data-testid="application-confirmation"]',
      '[data-qa="application-confirmation"]',
      '.application-confirmation',
      '#application_confirmation',
      '.greenhouse-confirmation',
      '.ashby-application-form-success',
    ].join(', ');

    for (const root of [target, page]) {
      const confirmationDom = root.locator(selectors);
      if ((await confirmationDom.count().catch(() => 0)) > 0) {
        const text = await confirmationDom.first().innerText().catch(() => '');
        if (text.trim()) return `confirmation_dom:${text.trim().slice(0, 200)}`;
        return 'confirmation_dom';
      }
    }

    for (const root of [target, page]) {
      const text = await root
        .locator('body')
        .innerText({ timeout: 5000 })
        .catch(() => '');
      const textMatch = CONFIRMATION_PATTERNS.find((pattern) => pattern.test(text));
      if (textMatch) return textMatch.source;
    }

    for (const candidate of page.context().pages()) {
      const url = candidate.url();
      if (/thank[-_]?you|confirmation|application[-_]?submitted|success/.test(url)) {
        return `confirmation_url:${url}`;
      }
    }

    return null;
  }

  private async extractApplicationId(
    page: Page,
    target?: FormTarget,
  ): Promise<string | null> {
    const urls = [
      target?.url(),
      page.url(),
      ...page.context().pages().map((candidate) => candidate.url()),
    ].filter((value): value is string => Boolean(value));

    for (const url of urls) {
      const match =
        url.match(/application[_-]?id=([^&]+)/i) ??
        url.match(/confirmation\/([^/?#]+)/i);
      if (match?.[1]) return decodeURIComponent(match[1]);
    }
    return null;
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
