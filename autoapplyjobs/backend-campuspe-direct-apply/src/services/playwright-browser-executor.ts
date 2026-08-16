import type {
  BrowserExecutor,
  BrowserExecutorResult,
} from './browser-auto-submit.service';

export interface PlaywrightBrowserExecutorOptions {
  enabled: boolean;
  dryRun: boolean;
  executablePath?: string;
  timeoutMs: number;
}

const CONFIRMATION_PATTERNS = [
  /application submitted/i,
  /application has been submitted/i,
  /thank you for applying/i,
  /thank you for your application/i,
  /thanks for applying/i,
  /application received/i,
  /we received your application/i,
  /we've received your application/i,
  /successfully submitted/i,
  /application successfully submitted/i,
];

interface EvaluatedFormElement {
  id?: string;
  tagName: string;
  type?: string;

  ownerDocument: {
    getElementById(id: string): {
      textContent: string | null;
    } | null;
    querySelectorAll(selector: string): ArrayLike<{
      getAttribute(name: string): string | null;
      textContent: string | null;
    }>;
  };

  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;

  closest(selector: string): {
    querySelector(selector: string): {
      textContent: string | null;
    } | null;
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
  detected_ats: string;
  detected_blocker: string | null;
  fields_discovered: FieldDiagnostic[];
  fields_filled: FieldDiagnostic[];
  unresolved_required_fields: FieldDiagnostic[];
  resume_upload_result: string;
  submit_control_found: boolean;
  submit_click_result: string;
  validation_errors: string[];
  confirmation_evidence: string | null;
  final_executor_status: string | null;
  failure_reason: string | null;
}

function fullNameParts(
  fullName: string | null | undefined,
): {
  first: string | null;
  last: string | null;
} {
  const parts = (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return {
      first: null,
      last: null,
    };
  }

  return {
    first: parts[0] ?? null,
    last:
      parts.length > 1
        ? parts.slice(1).join(' ')
        : null,
  };
}

function stringValue(
  value: unknown,
): string | null {
  if (
    value === null ||
    value === undefined
  ) {
    return null;
  }

  if (typeof value === 'string') {
    return value.trim() || null;
  }

  if (
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value);
  }

  if (Array.isArray(value)) {
    const values = value
      .map((item) => {
        if (typeof item === 'string') {
          return item.trim();
        }

        if (
          typeof item === 'number' ||
          typeof item === 'boolean'
        ) {
          return String(item);
        }

        return '';
      })
      .filter(Boolean);

    return values.length
      ? values.join(', ')
      : null;
  }

  return null;
}

function yesNoValue(
  value: unknown,
): string | null {
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (typeof value === 'string') {
    const normalized =
      value.trim().toLowerCase();

    if (
      [
        'yes',
        'y',
        'true',
        '1',
      ].includes(normalized)
    ) {
      return 'Yes';
    }

    if (
      [
        'no',
        'n',
        'false',
        '0',
      ].includes(normalized)
    ) {
      return 'No';
    }

    return value.trim() || null;
  }

  return null;
}

function mimeTypeFromFilename(
  filename: string,
): string {
  const lower = filename.toLowerCase();

  if (lower.endsWith('.pdf')) {
    return 'application/pdf';
  }

  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  if (lower.endsWith('.doc')) {
    return 'application/msword';
  }

  return 'application/octet-stream';
}

export class PlaywrightBrowserExecutor
  implements BrowserExecutor
{
  constructor(
    private readonly options: PlaywrightBrowserExecutorOptions,
  ) {}

  async submit(
    input: Parameters<
      BrowserExecutor['submit']
    >[0],
  ): Promise<BrowserExecutorResult> {
    if (!this.options.enabled) {
      return {
        status: 'needs_review',
        submitted: false,
        confirmed: false,
        failure_reason:
          'browser_executor_not_enabled',
      };
    }

    if (this.options.dryRun) {
      return {
        status: 'needs_review',
        submitted: false,
        confirmed: false,
        failure_reason:
          'browser_executor_dry_run',
      };
    }

    if (!this.options.executablePath) {
      return {
        status: 'needs_review',
        submitted: false,
        confirmed: false,
        failure_reason:
          'missing_chrome_executable_path',
      };
    }

    const { chromium } =
      await import('playwright-core');

    const browser =
      await chromium.launch({
        executablePath:
          this.options.executablePath,

        headless: true,
      });

    try {
      const page =
        await browser.newPage();

      page.setDefaultTimeout(
        this.options.timeoutMs,
      );

      const diagnostics: BrowserAttemptDiagnostics = {
        application_key: input.payload.application_key,
        source_platform:
          input.job.source_platform ??
          input.payload.job.source_platform ??
          null,
        job_url: input.targetUrl,
        final_page_url: input.targetUrl,
        detected_ats: this.detectAts(input.targetUrl),
        detected_blocker: null,
        fields_discovered: [],
        fields_filled: [],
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
        diagnostics.final_page_url =
          page.url();
        diagnostics.final_executor_status =
          result.status;
        diagnostics.failure_reason =
          result.failure_reason ?? null;

        console.log(
          '[browser-auto-submit] attempt diagnostics',
          diagnostics,
        );

        return result;
      };

      console.log(
        '[browser-auto-submit] opening job',
        {
          targetUrl: input.targetUrl,
        },
      );

      await page.goto(
        input.targetUrl,
        {
          waitUntil:
            'domcontentloaded',

          timeout:
            this.options.timeoutMs,
        },
      );

      await page.waitForTimeout(1500);

      const blocker =
        await this.detectBlocker(
          page,
        );

      if (blocker) {
        diagnostics.detected_blocker =
          blocker;

        return finish({
          status:
            'manual_action_required',

          submitted: false,
          confirmed: false,
          failure_reason: blocker,
        });
      }

      const filled =
        await this.fillForm(
          page,
          input,
        );

      diagnostics.fields_discovered =
        filled.fieldsDiscovered;
      diagnostics.fields_filled =
        filled.fieldsFilled;
      diagnostics.unresolved_required_fields =
        filled.unresolvedRequiredFields;
      diagnostics.resume_upload_result =
        filled.resumeUploadResult;

      if (!filled.canSubmit) {
        return finish({
          status: filled.manual
            ? 'manual_action_required'
            : 'needs_review',

          submitted: false,
          confirmed: false,
          failure_reason:
            filled.reason,
        });
      }

      const submit =
        await this.findSubmitButton(
          page,
        );

      if (!submit) {
        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason:
            'submit_button_not_found',
        });
      }

      diagnostics.submit_control_found =
        true;

      const beforeUrl =
        page.url();

      const beforeTitle =
        await page
          .title()
          .catch(() => '');

      const submitText =
        await submit
          .innerText()
          .catch(() => '');

      console.log(
        '[browser-auto-submit] before submit',
        {
          targetUrl:
            input.targetUrl,

          beforeUrl,
          beforeTitle,
          submitText,
        },
      );

      try {
        await submit.click({
          timeout:
            this.options.timeoutMs,
        });

        diagnostics.submit_click_result =
          'clicked';
      } catch (error) {
        diagnostics.submit_click_result =
          'click_failed';

        console.log(
          '[browser-auto-submit] submit click failed',
          {
            error:
              error instanceof Error
                ? error.message
                : String(error),
          },
        );

        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason:
            'submit_click_failed',
        });
      }

      await Promise.race([
        page
          .waitForLoadState(
            'networkidle',
            {
              timeout: 10000,
            },
          )
          .catch(() => undefined),

        page.waitForTimeout(3000),
      ]);

      await page.waitForTimeout(1500);

      const afterUrl =
        page.url();

      const afterTitle =
        await page
          .title()
          .catch(() => '');

      const afterBodyText =
        await page
          .locator('body')
          .innerText({
            timeout: 5000,
          })
          .catch(() => '');

      const confirmed =
        await this.detectConfirmation(
          page,
        );

      diagnostics.confirmation_evidence =
        confirmed;

      const validationErrors =
        await this.detectValidationErrors(
          page,
        );

      diagnostics.validation_errors =
        validationErrors;

      console.log(
        '[browser-auto-submit] after submit',
        {
          targetUrl:
            input.targetUrl,

          beforeUrl,
          afterUrl,

          beforeTitle,
          afterTitle,

          submitText,
          confirmed,

          validationErrors,

          bodyPreview:
            afterBodyText.slice(
              0,
              3000,
            ),
        },
      );

      if (!confirmed) {
        if (
          validationErrors.length > 0
        ) {
          console.log(
            '[browser-auto-submit] validation errors after submit',
            validationErrors,
          );

          return finish({
            status: 'needs_review',
            submitted: false,
            confirmed: false,
            failure_reason:
              'validation_errors_after_submit',
          });
        }

        return finish({
          status: 'needs_review',
          submitted: false,
          confirmed: false,
          failure_reason:
            'confirmation_not_detected',
        });
      }

      return finish({
        status: 'submitted',
        submitted: true,
        confirmed: true,

        external_application_id:
          await this.extractApplicationId(
            page,
          ),

        evidence: confirmed,
      });
    } finally {
      await browser.close();
    }
  }

  private async fillForm(
    page: import('playwright-core').Page,

    input: Parameters<
      BrowserExecutor['submit']
    >[0],
  ): Promise<FillFormResult> {
    const names =
      fullNameParts(
        input.student.full_name,
      );

    /*
     * Cast to Record<string, unknown>
     * intentionally.
     *
     * n8n's answer bank may contain more
     * fields than the strict backend schema
     * currently exposes as TypeScript
     * properties.
     */
    const answerBank =
      input.payload.answer_bank as Record<
        string,
        unknown
      >;

    const payloadStudent =
      (
        input.payload.student ?? {}
      ) as Record<
        string,
        unknown
      >;

    const answers: Record<
      string,
      string | null
    > = {
      full_name:
        input.student.full_name,

      first_name:
        names.first,

      last_name:
        names.last,

      email:
        input.student.email,

      phone: stringValue(
        payloadStudent.whatsapp_number ??
          payloadStudent.phone ??
          answerBank.whatsapp_number ??
          answerBank.phone,
      ),

      linkedin: stringValue(
        payloadStudent.linkedin_url ??
          answerBank.linkedin,
      ),

      github: stringValue(
        payloadStudent.github_url ??
          answerBank.github,
      ),

      portfolio: stringValue(
        payloadStudent.portfolio_url ??
          answerBank.portfolio,
      ),

      location: stringValue(
        payloadStudent.location ??
          answerBank.current_city,
      ),

      country: stringValue(
        answerBank.country,
      ),

      address: stringValue(
        payloadStudent.address ??
          answerBank.address,
      ),

      university: stringValue(
        payloadStudent.university ??
          answerBank.university,
      ),

      degree: stringValue(
        payloadStudent.degree ??
          answerBank.degree ??
          input.student.education,
      ),

      graduation_year:
        stringValue(
          payloadStudent.graduation_year ??
            answerBank.graduation_year,
        ),

      experience: stringValue(
        payloadStudent.experience ??
          answerBank.experience ??
          input.student.experience,
      ),

      skills: (
        input.student.skills ?? []
      ).join(', '),

      work_authorization:
        yesNoValue(
          answerBank.work_authorization,
        ) ??
        stringValue(
          answerBank.work_authorization,
        ),

      sponsorship:
        yesNoValue(
          answerBank.visa_sponsorship_required,
        ),

      relocation:
        yesNoValue(
          answerBank.willing_to_relocate,
        ),

      notice_period:
        stringValue(
          answerBank.notice_period,
        ),

      salary_expectation:
        stringValue(
          answerBank.salary_expectation,
        ),
    };

    const fieldsDiscovered:
      FieldDiagnostic[] = [];
    const fieldsFilled:
      FieldDiagnostic[] = [];

    const resumeUrl =
      stringValue(
        input.payload.resume_url ??
          payloadStudent.resume_url,
      );

    let resumeFile:
      | ResumeFile
      | null = null;
    let resumeUploadResult =
      resumeUrl
        ? 'download_pending'
        : 'not_provided';

    if (resumeUrl) {
      resumeFile =
        await this.downloadResume(
          resumeUrl,
        );

      if (!resumeFile) {
        resumeUploadResult =
          'download_failed';

        console.log(
          '[browser-auto-submit] resume download failed',
          {
            resumeUrl,
          },
        );
      } else {
        resumeUploadResult =
          'downloaded';
      }
    }

    const controls =
      await page
        .locator(
          [
            'input',
            'textarea',
            'select',
            '[role="combobox"]',
            '[contenteditable="true"]',
            '[aria-haspopup="listbox"]',
          ].join(', '),
        )
        .elementHandles();

    const missingRequired:
      ControlMeta[] = [];

    for (const control of controls) {
      const visible =
        await control
          .isVisible()
          .catch(() => true);

      if (!visible) {
        continue;
      }

      const meta =
        await control.evaluate(
          (
            inputEl: EvaluatedFormElement,
          ): ControlMeta => {
            const id =
              inputEl.id;

            const labels =
              Array.from(
                inputEl.ownerDocument.querySelectorAll(
                  'label',
                ),
              );

            const label =
              id
                ? labels.find(
                    (
                      candidate,
                    ) =>
                      candidate.getAttribute(
                        'for',
                      ) === id,
                  )?.textContent
                : '';

            const wrappedLabel =
              inputEl.closest(
                'label',
              )?.textContent || '';

            const aria =
              inputEl.getAttribute(
                'aria-label',
              ) || '';

            const labelledBy =
              inputEl.getAttribute(
                'aria-labelledby',
              ) || '';

            const labelledByText =
              labelledBy
                .split(/\s+/)
                .map((id) =>
                  inputEl.ownerDocument.getElementById(id)
                    ?.textContent || '',
                )
                .join(' ');

            const name =
              inputEl.getAttribute(
                'name',
              ) || '';

            const placeholder =
              inputEl.getAttribute(
                'placeholder',
              ) || '';

            const role =
              inputEl.getAttribute(
                'role',
              ) || '';

            const ariaAutocomplete =
              inputEl.getAttribute(
                'aria-autocomplete',
              ) || '';

            const ariaExpanded =
              inputEl.getAttribute(
                'aria-expanded',
              ) || '';

            const fieldset =
              inputEl.closest(
                'fieldset',
              );

            const legend =
              fieldset
                ?.querySelector(
                  'legend',
                )
                ?.textContent || '';

            const nearby =
              inputEl.closest(
                [
                  '[data-testid*="question"]',
                  '[data-qa*="question"]',
                  '[class*="question"]',
                  '[class*="field"]',
                  '[class*="form-group"]',
                  '[class*="application"]',
                  'li',
                  'div',
                ].join(', '),
              )?.textContent || '';

            const value =
              inputEl.getAttribute(
                'value',
              ) || '';

            const rawText = [
              legend,
              label,
              wrappedLabel,
              aria,
              labelledByText,
              name,
              placeholder,
              value,
              nearby,
            ]
              .filter(Boolean)
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();

            return {
              tag:
                inputEl.tagName.toLowerCase(),

              type:
                inputEl.type || '',

              name,

              placeholder,

              role,

              ariaAutocomplete,

              ariaExpanded,

              value,

              required:
                inputEl.hasAttribute(
                  'required',
                ) ||
                inputEl.getAttribute(
                  'aria-required',
                ) === 'true',

              text: rawText
                .slice(0, 500)
                .toLowerCase(),
            };
          },
        );

      if (
        [
          'hidden',
          'submit',
          'button',
        ].includes(meta.type)
      ) {
        continue;
      }

      const diagnostic =
        this.toFieldDiagnostic(meta);

      fieldsDiscovered.push(
        diagnostic,
      );

      if (
        meta.text.includes(
          'captcha',
        )
      ) {
        return {
          canSubmit: false,
          manual: true,
          reason:
            'captcha_or_antibot',
          fieldsDiscovered,
          fieldsFilled,
          unresolvedRequiredFields:
            [],
          resumeUploadResult,
        };
      }

      /*
       * Resume / file upload
       */
      if (meta.type === 'file') {
        if (!resumeFile) {
          if (meta.required) {
            missingRequired.push(
              meta,
            );
            resumeUploadResult =
              'missing_required_resume';
          }

          continue;
        }

        try {
          await control.setInputFiles({
            name:
              resumeFile.name,

            mimeType:
              resumeFile.mimeType,

            buffer:
              resumeFile.buffer,
          });

          console.log(
            '[browser-auto-submit] resume uploaded',
            {
              filename:
                resumeFile.name,

              field:
                meta.text,
            },
          );

          resumeUploadResult =
            'uploaded';
          fieldsFilled.push(
            diagnostic,
          );
        } catch (error) {
          console.log(
            '[browser-auto-submit] resume upload failed',
            {
              field:
                meta.text,

              error:
                error instanceof Error
                  ? error.message
                  : String(error),
            },
          );

          if (meta.required) {
            missingRequired.push(
              meta,
            );
            resumeUploadResult =
              'upload_failed';
          }
        }

        continue;
      }

      const answer =
        this.matchAnswer(
          meta.text,
          answers,
        );

      /*
       * Required field for which CampusPe
       * has no saved answer.
       *
       * Do NOT invent one.
       */
      if (!answer) {
        if (meta.required) {
          missingRequired.push(
            meta,
          );
        }

        continue;
      }

      try {
        /*
         * Native <select>
         */
        if (meta.tag === 'select') {
          const selected =
            await control
              .selectOption({
                label: answer,
              })
              .catch(
                () => [],
              );

          if (
            selected.length === 0
          ) {
            await control
              .selectOption({
                value: answer,
              })
              .catch(
                () => [],
              );
          }

          const selectedValue =
            await control
              .evaluate(
                (
                  element: {
                    value?: string;
                  },
                ) => element.value ?? '',
              )
              .catch(() => '');

          if (selectedValue) {
            fieldsFilled.push(
              diagnostic,
            );
          } else if (meta.required) {
            missingRequired.push(
              meta,
            );
          }

          continue;
        }

        /*
         * Radio button.
         *
         * Only select when the stored answer
         * matches this radio's label/value.
         */
        if (meta.type === 'radio') {
          const radioValue =
            (
              await control.getAttribute(
                'value',
              )
            ) ?? '';

          const combined =
            `${meta.text} ${radioValue}`.toLowerCase();

          if (
            this.answerMatchesChoice(
              answer,
              combined,
            )
          ) {
            await control.check();
            fieldsFilled.push(
              diagnostic,
            );
          }

          continue;
        }

        /*
         * Checkbox.
         *
         * We only auto-check consent /
         * acknowledgement fields.
         * We do not guess demographic or
         * eligibility answers.
         */
        if (
          meta.type === 'checkbox'
        ) {
          if (
            /agree|acknowledge|confirm|consent|privacy|terms/i.test(
              meta.text,
            )
          ) {
            await control.check();
            fieldsFilled.push(
              diagnostic,
            );
          } else if (
            meta.required
          ) {
            missingRequired.push(
              meta,
            );
          }

          continue;
        }

        /*
         * React / custom ATS combobox.
         */
        if (
          meta.role === 'combobox' ||
          meta.ariaAutocomplete ===
            'list'
        ) {
          const handled =
            await this.fillCombobox(
              page,
              control,
              answer,
            );

          if (
            !handled &&
            meta.required
          ) {
            missingRequired.push(
              meta,
            );
          } else if (handled) {
            fieldsFilled.push(
              diagnostic,
            );
          }

          continue;
        }

        /*
         * Standard text/textarea/etc.
         */
        await control.fill(
          answer,
        );
        fieldsFilled.push(
          diagnostic,
        );
      } catch (error) {
        console.log(
          '[browser-auto-submit] field fill failed',
          {
            field:
              meta.text,

            error:
              error instanceof Error
                ? error.message
                : String(error),
          },
        );

        if (meta.required) {
          missingRequired.push(
            meta,
          );
        }
      }
    }

    /*
     * Report ALL missing fields in one run,
     * not just the first one.
     */
    if (
      missingRequired.length > 0
    ) {
      const uniqueMissing =
        this.uniqueControls(
          missingRequired,
        );

      console.log(
        '[browser-auto-submit] missing required answers',
        {
          count:
            uniqueMissing.length,

          fields:
            uniqueMissing.map(
              (field) => ({
                tag:
                  field.tag,

                type:
                  field.type,

                name:
                  field.name,

                placeholder:
                  field.placeholder,

                role:
                  field.role,

                text:
                  field.text,
              }),
            ),

          availableAnswerKeys:
            Object.keys(
              answers,
            ).filter(
              (key) =>
                answers[key] !==
                  null &&
                answers[key] !==
                  '',
            ),
        },
      );

      return {
        canSubmit: false,
        reason:
          'missing_required_answer',
        fieldsDiscovered,
        fieldsFilled,
        unresolvedRequiredFields:
          uniqueMissing.map((field) =>
            this.toFieldDiagnostic(
              field,
            ),
          ),
        resumeUploadResult,
      };
    }

    const stillUnresolved =
      await this.collectUnresolvedRequiredFields(
        page,
      );

    if (
      stillUnresolved.length > 0
    ) {
      return {
        canSubmit: false,
        reason:
          'missing_required_answer',
        fieldsDiscovered,
        fieldsFilled,
        unresolvedRequiredFields:
          stillUnresolved.map((field) =>
            this.toFieldDiagnostic(
              field,
            ),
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

  private toFieldDiagnostic(
    field: ControlMeta,
  ): FieldDiagnostic {
    return {
      tag: field.tag,
      type: field.type,
      name: field.name,
      required: field.required,
      role: field.role,
      text: field.text,
    };
  }

  private uniqueControls(
    fields: ControlMeta[],
  ): ControlMeta[] {
    return fields.filter(
      (current, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.text ===
              current.text &&
            candidate.type ===
              current.type &&
            candidate.name ===
              current.name,
        ) === index,
    );
  }

  private async collectUnresolvedRequiredFields(
    page: import('playwright-core').Page,
  ): Promise<ControlMeta[]> {
    const fields =
      await page
        .locator(
          [
            'input[required]',
            'textarea[required]',
            'select[required]',
            '[aria-required="true"]',
          ].join(', '),
        )
        .elementHandles();

    const unresolved:
      ControlMeta[] = [];

    for (const field of fields) {
      const visible =
        await field
          .isVisible()
          .catch(() => true);

      if (!visible) {
        continue;
      }

      const meta =
        await field.evaluate(
          (
            inputEl: EvaluatedFormElement,
          ): ControlMeta => {
            const id =
              inputEl.id;

            const labels =
              Array.from(
                inputEl.ownerDocument.querySelectorAll(
                  'label',
                ),
              );

            const label =
              id
                ? labels.find(
                    (
                      candidate,
                    ) =>
                      candidate.getAttribute(
                        'for',
                      ) === id,
                  )?.textContent
                : '';

            const fieldset =
              inputEl.closest(
                'fieldset',
              );

            const legend =
              fieldset
                ?.querySelector(
                  'legend',
                )
                ?.textContent || '';

            const text = [
              legend,
              label,
              inputEl.closest(
                'label',
              )?.textContent || '',
              inputEl.getAttribute(
                'aria-label',
              ) || '',
              inputEl.getAttribute(
                'name',
              ) || '',
              inputEl.getAttribute(
                'placeholder',
              ) || '',
            ]
              .filter(Boolean)
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 500)
              .toLowerCase();

            return {
              tag:
                inputEl.tagName.toLowerCase(),
              type:
                inputEl.type || '',
              name:
                inputEl.getAttribute(
                  'name',
                ) || '',
              placeholder:
                inputEl.getAttribute(
                  'placeholder',
                ) || '',
              required:
                true,
              role:
                inputEl.getAttribute(
                  'role',
                ) || '',
              ariaAutocomplete:
                inputEl.getAttribute(
                  'aria-autocomplete',
                ) || '',
              ariaExpanded:
                inputEl.getAttribute(
                  'aria-expanded',
                ) || '',
              value:
                inputEl.getAttribute(
                  'value',
                ) || '',
              text,
            };
          },
        );

      const hasValue =
        await field
          .evaluate(
            (
              element: {
                value?: string;
                checked?: boolean;
                files?: { length: number };
                getAttribute(
                  name: string,
                ): string | null;
                textContent?: string | null;
              },
            ) => {
              const type =
                (
                  element.getAttribute(
                    'type',
                  ) || ''
                ).toLowerCase();

              if (
                type === 'radio' ||
                type === 'checkbox'
              ) {
                return element.checked === true;
              }

              if (type === 'file') {
                return (
                  element.files?.length ??
                  0
                ) > 0;
              }

              return Boolean(
                (
                  element.value ??
                  element.textContent ??
                  ''
                )
                  .trim()
                  .length,
              );
            },
          )
          .catch(() => true);

      if (!hasValue) {
        unresolved.push(meta);
      }
    }

    return this.uniqueControls(
      unresolved,
    );
  }

  private matchAnswer(
    text: string,

    answers: Record<
      string,
      string | null
    >,
  ): string | null {
    /*
     * Specific fields MUST come before
     * generic "name" matching.
     */

    if (
      /first.*name/.test(text)
    ) {
      return (
        answers.first_name ??
        null
      );
    }

    if (
      /last.*name|surname|family.*name/.test(
        text,
      )
    ) {
      return (
        answers.last_name ??
        null
      );
    }

    if (
      /full.*name/.test(text)
    ) {
      return (
        answers.full_name ??
        null
      );
    }

    if (/e-?mail/.test(text)) {
      return answers.email ?? null;
    }

    if (
      /phone|mobile|telephone/.test(
        text,
      )
    ) {
      return answers.phone ?? null;
    }

    if (/linkedin/.test(text)) {
      return (
        answers.linkedin ?? null
      );
    }

    if (/github/.test(text)) {
      return (
        answers.github ?? null
      );
    }

    if (
      /portfolio|personal website|website url/.test(
        text,
      )
    ) {
      return (
        answers.portfolio ??
        null
      );
    }

    /*
     * Country BEFORE location.
     */
    if (/country/.test(text)) {
      return (
        answers.country ?? null
      );
    }

    if (
      /location|city|current city/.test(
        text,
      )
    ) {
      return (
        answers.location ??
        null
      );
    }

    if (/address/.test(text)) {
      return (
        answers.address ?? null
      );
    }

    if (
      /university|college|school|institution/.test(
        text,
      )
    ) {
      return (
        answers.university ??
        null
      );
    }

    if (
      /degree|education|qualification/.test(
        text,
      )
    ) {
      return (
        answers.degree ?? null
      );
    }

    if (
      /graduation|grad year|graduating year|year of graduation/.test(
        text,
      )
    ) {
      return (
        answers.graduation_year ??
        null
      );
    }

    /*
     * Sponsorship MUST come before generic
     * work authorization.
     */
    if (
      /sponsor|sponsorship|visa sponsorship/.test(
        text,
      )
    ) {
      return (
        answers.sponsorship ??
        null
      );
    }

    if (
      /authorized to work|work authorization|legally authorized|right to work|eligible to work/.test(
        text,
      )
    ) {
      return (
        answers.work_authorization ??
        null
      );
    }

    if (
      /relocat|willing to move/.test(
        text,
      )
    ) {
      return (
        answers.relocation ??
        null
      );
    }

    if (
      /notice period|when can you start|availability to start|start date/.test(
        text,
      )
    ) {
      return (
        answers.notice_period ??
        null
      );
    }

    if (
      /salary expectation|expected salary|compensation expectation|desired salary|expected compensation/.test(
        text,
      )
    ) {
      return (
        answers.salary_expectation ??
        null
      );
    }

    if (
      /experience|years of experience/.test(
        text,
      )
    ) {
      return (
        answers.experience ??
        null
      );
    }

    if (/skills/.test(text)) {
      return answers.skills ?? null;
    }

    /*
     * Generic Name is deliberately last.
     */
    if (
      /\bname\b/.test(text)
    ) {
      return (
        answers.full_name ??
        null
      );
    }

    return null;
  }

  private answerMatchesChoice(
    answer: string,
    choiceText: string,
  ): boolean {
    const normalizedAnswer =
      answer
        .trim()
        .toLowerCase();

    const normalizedChoice =
      choiceText
        .trim()
        .toLowerCase();

    if (
      normalizedAnswer === 'yes'
    ) {
      return (
        /\byes\b/.test(
          normalizedChoice,
        ) ||
        normalizedChoice === 'true'
      );
    }

    if (
      normalizedAnswer === 'no'
    ) {
      return (
        /\bno\b/.test(
          normalizedChoice,
        ) ||
        normalizedChoice ===
          'false'
      );
    }

    return normalizedChoice.includes(
      normalizedAnswer,
    );
  }

  private async fillCombobox(
    page: import('playwright-core').Page,

    control: import('playwright-core').ElementHandle,

    answer: string,
  ): Promise<boolean> {
    try {
      await control.click();

      await control.fill(
        answer,
      );

      await page.waitForTimeout(
        500,
      );

      /*
       * First try ARIA options.
       */
      const exactOption =
        page
          .getByRole('option', {
            name: answer,
            exact: true,
          })
          .first();

      if (
        (await exactOption.count()) >
        0
      ) {
        await exactOption.click();

        return true;
      }

      const fuzzyOption =
        page
          .getByRole('option', {
            name: new RegExp(
              this.escapeRegExp(
                answer,
              ),
              'i',
            ),
          })
          .first();

      if (
        (await fuzzyOption.count()) >
        0
      ) {
        await fuzzyOption.click();

        return true;
      }

      /*
       * Common custom dropdown fallback.
       */
      await control.press(
        'ArrowDown',
      );

      await control.press(
        'Enter',
      );

      return true;
    } catch (error) {
      console.log(
        '[browser-auto-submit] combobox fill failed',
        {
          answer,

          error:
            error instanceof Error
              ? error.message
              : String(error),
        },
      );

      return false;
    }
  }

  private async downloadResume(
    resumeUrl: string,
  ): Promise<ResumeFile | null> {
    try {
      const url =
        new URL(resumeUrl);

      /*
       * Do not treat example.com placeholders
       * as real resumes.
       */
      if (
        url.hostname ===
        'example.com'
      ) {
        console.log(
          '[browser-auto-submit] placeholder resume URL detected',
          {
            resumeUrl,
          },
        );

        return null;
      }

      const response =
        await fetch(resumeUrl);

      if (!response.ok) {
        console.log(
          '[browser-auto-submit] resume fetch returned error',
          {
            status:
              response.status,

            resumeUrl,
          },
        );

        return null;
      }

      const arrayBuffer =
        await response.arrayBuffer();

      if (
        arrayBuffer.byteLength ===
        0
      ) {
        return null;
      }

      let filename =
        decodeURIComponent(
          url.pathname
            .split('/')
            .filter(Boolean)
            .pop() ??
            'resume.pdf',
        );

      if (
        !/\.(pdf|doc|docx)$/i.test(
          filename,
        )
      ) {
        filename =
          'resume.pdf';
      }

      const responseMime =
        response.headers
          .get('content-type')
          ?.split(';')[0]
          ?.trim();

      const mimeType =
        responseMime &&
        responseMime !==
          'text/html'
          ? responseMime
          : mimeTypeFromFilename(
              filename,
            );

      return {
        name: filename,
        mimeType,
        buffer: Buffer.from(
          arrayBuffer,
        ),
      };
    } catch (error) {
      console.log(
        '[browser-auto-submit] resume download error',
        {
          resumeUrl,

          error:
            error instanceof Error
              ? error.message
              : String(error),
        },
      );

      return null;
    }
  }

  private async findSubmitButton(
    page: import('playwright-core').Page,
  ): Promise<
    import('playwright-core').Locator | null
  > {
    const candidates = [
      page
        .getByRole('button', {
          name: /submit application/i,
        })
        .first(),

      page
        .getByRole('button', {
          name: /submit/i,
        })
        .first(),

      page
        .getByRole('button', {
          name: /send application/i,
        })
        .first(),

      page
        .getByRole('button', {
          name: /complete application/i,
        })
        .first(),

      page
        .locator(
          'input[type="submit"]',
        )
        .first(),
    ];

    for (const candidate of candidates) {
      if (
        (await candidate.count()) >
        0
      ) {
        return candidate;
      }
    }

    return null;
  }

  private async detectBlocker(
    page: import('playwright-core').Page,
  ): Promise<string | null> {
    const text =
      await page
        .locator('body')
        .innerText({
          timeout: 5000,
        })
        .catch(() => '');

    for (
      const blocker of
        BLOCKER_PATTERNS
    ) {
      if (
        blocker.pattern.test(
          text,
        )
      ) {
        return blocker.reason;
      }
    }

    return null;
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

    const errors:
      string[] = [];

    for (
      const selector of selectors
    ) {
      const locator =
        page.locator(selector);

      const count =
        await locator
          .count()
          .catch(() => 0);

      const limit =
        Math.min(count, 20);

      for (
        let index = 0;
        index < limit;
        index += 1
      ) {
        const text =
          await locator
            .nth(index)
            .innerText()
            .catch(() => '');

        const clean =
          text.trim();

        if (
          clean &&
          !errors.includes(clean)
        ) {
          errors.push(clean);
        }
      }
    }

    return errors.slice(
      0,
      20,
    );
  }

  private async detectConfirmation(
    page: import('playwright-core').Page,
  ): Promise<string | null> {
    await page.waitForTimeout(
      1500,
    );

    const text =
      await page
        .locator('body')
        .innerText({
          timeout: 5000,
        })
        .catch(() => '');

    const textMatch =
      CONFIRMATION_PATTERNS.find(
        (pattern) =>
          pattern.test(text),
      );

    if (textMatch) {
      return textMatch.source;
    }

    /*
     * Positive confirmation URL patterns.
     * We still require a clearly positive
     * confirmation-like URL.
     */
    const url =
      page.url();

    if (
      /thank[-_]?you|confirmation|application[-_]?submitted/i.test(
        url,
      )
    ) {
      return `confirmation_url:${url}`;
    }

    return null;
  }

  private async extractApplicationId(
    page: import('playwright-core').Page,
  ): Promise<string | null> {
    const url =
      page.url();

    const match =
      url.match(
        /application[_-]?id=([^&]+)/i,
      ) ??
      url.match(
        /confirmation\/([^/?#]+)/i,
      );

    return match?.[1]
      ? decodeURIComponent(
          match[1],
        )
      : null;
  }

  private escapeRegExp(
    value: string,
  ): string {
    return value.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
  }
}
