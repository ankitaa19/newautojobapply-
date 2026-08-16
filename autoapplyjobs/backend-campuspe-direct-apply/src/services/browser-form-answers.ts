export function fullNameParts(
  fullName: string | null | undefined,
): { first: string | null; last: string | null } {
  const parts = (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return { first: null, last: null };
  }

  return {
    first: parts[0] ?? null,
    last: parts.length > 1 ? parts.slice(1).join(' ') : null,
  };
}

export function stringValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (typeof value === 'string') return value.trim() || null;

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (Array.isArray(value)) {
    const values = value
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (typeof item === 'number' || typeof item === 'boolean') {
          return String(item);
        }
        return '';
      })
      .filter(Boolean);

    return values.length ? values.join(', ') : null;
  }

  return null;
}

export function yesNoValue(value: unknown): string | null {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['yes', 'y', 'true', '1'].includes(normalized)) return 'Yes';
    if (['no', 'n', 'false', '0'].includes(normalized)) return 'No';
    return value.trim() || null;
  }

  return null;
}

export function matchAnswer(
  text: string,
  answers: Record<string, string | null>,
): string | null {
  const normalized = text.toLowerCase();

  if (/first.*name/.test(normalized)) return answers.first_name ?? null;
  if (/last.*name|surname|family.*name/.test(normalized)) {
    return answers.last_name ?? null;
  }
  if (/full.*name/.test(normalized)) return answers.full_name ?? null;
  if (/e-?mail/.test(normalized)) return answers.email ?? null;
  if (/phone|mobile|telephone|whatsapp/.test(normalized)) {
    return answers.phone ?? answers.whatsapp_number ?? null;
  }
  if (/linkedin/.test(normalized)) return answers.linkedin ?? null;
  if (/github/.test(normalized)) return answers.github ?? null;
  if (/portfolio|personal website|website url/.test(normalized)) {
    return answers.portfolio ?? null;
  }
  if (/country/.test(normalized)) return answers.country ?? null;
  if (/location|city|current city/.test(normalized)) {
    return answers.location ?? answers.city ?? null;
  }
  if (/address/.test(normalized)) return answers.address ?? null;
  if (/university|college|school|institution/.test(normalized)) {
    return answers.university ?? answers.college ?? null;
  }
  if (/degree|education|qualification/.test(normalized)) {
    return answers.degree ?? null;
  }
  if (/graduation|grad year|graduating year|year of graduation/.test(normalized)) {
    return answers.graduation_year ?? null;
  }
  if (/sponsor|sponsorship|visa sponsorship/.test(normalized)) {
    return answers.sponsorship ?? answers.visa_sponsorship_required ?? null;
  }
  if (
    /authorized to work|work authorization|legally authorized|right to work|eligible to work/.test(
      normalized,
    )
  ) {
    return answers.work_authorization ?? null;
  }
  if (/relocat|willing to move/.test(normalized)) {
    return answers.relocation ?? answers.willing_to_relocate ?? null;
  }
  if (/notice period|when can you start|availability to start|start date/.test(normalized)) {
    return answers.notice_period ?? null;
  }
  if (
    /salary expectation|expected salary|compensation expectation|desired salary|expected compensation/.test(
      normalized,
    )
  ) {
    return answers.salary_expectation ?? null;
  }
  if (/experience|years of experience/.test(normalized)) {
    return answers.experience ?? null;
  }
  if (/skills/.test(normalized)) return answers.skills ?? null;
  if (/\bname\b/.test(normalized)) return answers.full_name ?? null;

  return null;
}

export function answerMatchesChoice(answer: string, choiceText: string): boolean {
  const normalizedAnswer = answer.trim().toLowerCase();
  const normalizedChoice = choiceText.trim().toLowerCase();

  if (normalizedAnswer === 'yes') {
    return /\byes\b/.test(normalizedChoice) || normalizedChoice === 'true';
  }

  if (normalizedAnswer === 'no') {
    return /\bno\b/.test(normalizedChoice) || normalizedChoice === 'false';
  }

  return (
    normalizedChoice === normalizedAnswer ||
    normalizedChoice.includes(normalizedAnswer) ||
    normalizedAnswer.includes(normalizedChoice)
  );
}

export function isConsentCheckbox(text: string): boolean {
  return /agree|acknowledge|confirm|consent|privacy|terms|i understand/i.test(
    text,
  );
}

export function isPlaceholderResumeUrl(resumeUrl: string): boolean {
  try {
    const url = new URL(resumeUrl);
    const host = url.hostname.toLowerCase();
    return (
      host === 'example.com' ||
      host === 'www.example.com' ||
      host.endsWith('.example.com')
    );
  } catch {
    return true;
  }
}

export function mimeTypeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  return 'application/octet-stream';
}

export const CONFIRMATION_PATTERNS = [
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
  /your application was submitted/i,
];
