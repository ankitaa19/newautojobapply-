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
      page.setDefaultTimeout(this.options.timeoutMs);

      const diagnostics: BrowserAttemptDiagnostics = {
        application_key: input.payload.application_key,
        source_platform:
          input.job.source_platform ?? input.payload.job.source_platform ?? null,
        job_url: input.targetUrl,
        final_page_url: input.targetUrl,
        detected_ats: detectAts(input.targetUrl),
        detected_blocker: null,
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
        diagnostics.final_page_url = page.url();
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

      const filled = await this.fillForm(page, input);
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

      const submit = await this.findSubmitButton(page);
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
        page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined),
        page.waitForTimeout(3000),
      ]);
      await page.waitForTimeout(1500);

      const postSubmitBlocker = await this.detectBlocker(page);
      if (postSubmitBlocker) {
        diagnostics.detected_blocker = postSubmitBlocker;
        return finish({
          status: 'manual_action_required',
          submitted: false,
          confirmed: false,
          failure_reason: postSubmitBlocker,
        });
      }

      const validationErrors = await this.detectValidationErrors(page);
      diagnostics.validation_errors = validationErrors;
      if (validationErrors.length > 0) {
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason: 'validation_errors_after_submit',
        });
      }

      const confirmed = await this.detectConfirmation(page);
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
        external_application_id: await this.extractApplicationId(page),
        evidence: confirmed,
      });
    } finally {
      await browser.close();
    }
  }

  private async fillForm(
    page: import('playwright-core').Page,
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
      resumeUploadResult = resumeFile ? 'downloaded' : 'download_failed';
      if (!resumeFile) {
        this.logger.warn(
          {
            event: 'browser_auto_submit_resume_download_failed',
            application_key: input.payload.application_key,
          },
          'resume download failed',
        );
      }
    }

    const controls = await page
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
          const handled = await this.fillCombobox(page, control, answer);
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
        reason: 'missing_required_answer',
        fieldsDiscovered,
        fieldsFilled,
        unresolvedRequiredFields: uniqueMissing.map((field) =>
          this.toFieldDiagnostic(field),
        ),
        resumeUploadResult,
      };
    }

    const stillUnresolved = await this.collectUnresolvedRequiredFields(page);
    if (stillUnresolved.length > 0) {
      return {
        canSubmit: false,
        reason: 'missing_required_answer',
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
    control: import('playwright-core').ElementHandle,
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
    page: import('playwright-core').Page,
  ): Promise<ControlMeta[]> {
    const fields = await page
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
    page: import('playwright-core').Page,
    control: import('playwright-core').ElementHandle,
    answer: string,
  ): Promise<boolean> {
    try {
      await control.click();
      await control.fill('').catch(() => undefined);
      await control.fill(answer).catch(async () => {
        await page.keyboard.type(answer, { delay: 20 });
      });
      await page.waitForTimeout(400);

      const exactOption = page.getByRole('option', { name: answer, exact: true }).first();
      if ((await exactOption.count()) > 0) {
        await exactOption.click();
        return true;
      }

      const fuzzyOption = page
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

      await page.keyboard.press('Escape').catch(() => undefined);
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

  private async findSubmitButton(
    page: import('playwright-core').Page,
  ): Promise<import('playwright-core').Locator | null> {
    const candidates = [
      page.getByRole('button', { name: /submit application/i }).first(),
      page.getByRole('button', { name: /submit/i }).first(),
      page.getByRole('button', { name: /send application/i }).first(),
      page.getByRole('button', { name: /complete application/i }).first(),
      page.locator('input[type="submit"]').first(),
    ];

    for (const candidate of candidates) {
      if ((await candidate.count()) > 0 && (await candidate.isVisible().catch(() => false))) {
        return candidate;
      }
    }

    return null;
  }

  /**
   * Concrete application-blocking detection only.
   * Header/footer "Sign in" text alone must NOT trigger login_required.
   */
  private async detectBlocker(
    page: import('playwright-core').Page,
  ): Promise<string | null> {
    // Stringify the browser function so TypeScript does not require DOM libs.
    const signal = await page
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
    page: import('playwright-core').Page,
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
      const locator = page.locator(selector);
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
    page: import('playwright-core').Page,
  ): Promise<string | null> {
    await page.waitForTimeout(1000);

    const confirmationDom = page.locator(
      [
        '[data-testid="application-confirmation"]',
        '[data-qa="application-confirmation"]',
        '.application-confirmation',
        '#application_confirmation',
        '.greenhouse-confirmation',
        '.ashby-application-form-success',
      ].join(', '),
    );
    if ((await confirmationDom.count().catch(() => 0)) > 0) {
      const text = await confirmationDom.first().innerText().catch(() => '');
      if (text.trim()) return `confirmation_dom:${text.trim().slice(0, 200)}`;
      return 'confirmation_dom';
    }

    const text = await page
      .locator('body')
      .innerText({ timeout: 5000 })
      .catch(() => '');
    const textMatch = CONFIRMATION_PATTERNS.find((pattern) => pattern.test(text));
    if (textMatch) return textMatch.source;

    const url = page.url();
    if (/thank[-_]?you|confirmation|application[-_]?submitted|success/.test(url)) {
      return `confirmation_url:${url}`;
    }

    return null;
  }

  private async extractApplicationId(
    page: import('playwright-core').Page,
  ): Promise<string | null> {
    const url = page.url();
    const match =
      url.match(/application[_-]?id=([^&]+)/i) ??
      url.match(/confirmation\/([^/?#]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
