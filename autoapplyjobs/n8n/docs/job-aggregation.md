# Job Aggregation Workflow

## Purpose

The Job Aggregation workflow populates `public.campuspe_jobs` from external job sources. It should preserve source data where available, normalize carefully, and avoid fabricating missing information.

## Target Flow

```text
Source Fetch
  → Parse / Split
  → Raw Job Mapping
  → Normalize Job
  → Deterministic Enrichment
  → AI Enrichment when required
  → Finalize Enrichment
  → Valid Job?
  → Supabase Upsert
  → Metrics / Error Routing
```

## Important Fields

- `dedupe_key`: idempotency key for Supabase upsert conflict handling.
- `source_platform`: source platform such as an ATS or job board.
- `source_job_id`: source-native job identifier when available.
- `quality_score`: job-data quality score, not a personalized student match score.
- `unknown_fields`: source fields that could not be mapped safely.
- `enrichment_status`: status of deterministic/AI enrichment.
- `blocker_check_status`: status of login/MFA/captcha/assessment checks.
- `is_active`: whether the job is currently browseable.
- `last_seen_at`: latest successful observation by aggregation.
- `last_run_id`: workflow run identifier for audit/debug.

## Data Quality Rules

- `NULL` means unknown when the source does not provide a value.
- Do not fabricate salary, experience, country, CGPA, dates, or eligibility.
- Preserve `false`; do not convert it to `NULL`.
- Preserve `0`; do not convert it to `NULL`.
- Preserve `[]` where an empty array is meaningful.
- Trim strings; convert empty strings to `NULL` only when semantically appropriate.
- Do not blindly split ambiguous locations.

Example ambiguous location:

```text
SF, NYC, SEA, CHI
```

Keep:

```json
{
  "location": "SF, NYC, SEA, CHI",
  "city": null,
  "state": null,
  "country": null
}
```

until a trusted enrichment step resolves it.

## Supabase Upsert

Conceptual endpoint:

```text
POST https://<SUPABASE_PROJECT_REF>.supabase.co/rest/v1/campuspe_jobs?on_conflict=dedupe_key
```

Conceptual headers:

```text
apikey: <service role from secure credential>
Authorization: Bearer <service role from secure credential>
Content-Type: application/json
Prefer: resolution=merge-duplicates,return=representation
```

Never commit the service-role key.

## Existing Row Preservation

When upserting, do not overwrite a good existing value with `null` or `undefined` merely because the latest fetch omitted that field. Prefer:

```text
new non-null value
→ otherwise retain existing value
```

Fields intentionally refreshed every run include `last_seen_at`, `last_run_id`, `fetched_at`, and `is_active`.

## Stale Job Handling

Aggregation should update `last_seen_at` for observed jobs. A separate stale-job strategy may mark old jobs inactive when they have not been seen for a defined period. Do not invent expiry dates.

