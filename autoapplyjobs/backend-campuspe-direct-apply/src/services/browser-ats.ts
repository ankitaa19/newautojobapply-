export type DetectedAts =
  | 'greenhouse'
  | 'ashby'
  | 'lever'
  | 'workday'
  | 'unknown';

/**
 * Detect ATS from URL evidence first, then optional page HTML/text evidence.
 * Hostnames alone are insufficient (e.g. brex.com/careers?...gh_jid=...).
 */
export function detectAts(
  url: string,
  pageEvidence = '',
): DetectedAts {
  const haystack = `${url}\n${pageEvidence}`.toLowerCase();

  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }

  const host = parsed?.hostname.toLowerCase() ?? '';
  const path = parsed?.pathname.toLowerCase() ?? '';
  const search = parsed?.search.toLowerCase() ?? '';

  if (
    host.includes('greenhouse.io') ||
    host.includes('boards.greenhouse') ||
    search.includes('gh_jid=') ||
    /[?&]gh_jid=\d+/i.test(url) ||
    path.includes('/greenhouse') ||
    haystack.includes('greenhouse-job-board') ||
    (haystack.includes('data-mapped') && haystack.includes('greenhouse')) ||
    haystack.includes('grnhse')
  ) {
    return 'greenhouse';
  }

  if (
    host.includes('ashbyhq.com') ||
    host.includes('jobs.ashby') ||
    path.includes('/ashby') ||
    haystack.includes('ashbyhq') ||
    haystack.includes('ashby-job') ||
    haystack.includes('data-ashby')
  ) {
    return 'ashby';
  }

  if (
    host.includes('lever.co') ||
    host.includes('jobs.lever') ||
    path.includes('/lever') ||
    haystack.includes('postings.lever') ||
    haystack.includes('lever-jobs')
  ) {
    return 'lever';
  }

  if (
    host.includes('myworkdayjobs.com') ||
    host.includes('workday.com') ||
    path.includes('/workday') ||
    haystack.includes('workday application') ||
    haystack.includes('wd1.myworkday') ||
    haystack.includes('wd5.myworkday')
  ) {
    return 'workday';
  }

  return 'unknown';
}
