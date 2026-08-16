# CampusPe Student Auto Apply — Backend

Trusted gateway between the CampusPe frontend, Supabase/PostgreSQL and the existing
n8n **Student Auto Apply** workflow.

```
Student → CampusPe frontend → CampusPe backend → authenticate student
        → validate settings → create request row → sign trigger (HMAC-SHA256)
        → n8n accepts asynchronously → backend returns 202 + request_id
        → n8n workflow → signed completion callback → request DB update
        → frontend polls backend status/results APIs
```

The frontend never calls n8n and never sees the Supabase service role key, the
signing secret or the n8n URL. The backend is the only component that holds them.

## Stack

Node.js 20 · TypeScript (strict) · Fastify · Zod · Supabase JS · Pino · Vitest · ESLint

## Getting started

```bash
cd autoapplyjobs/backend
npm install
cp .env.example .env   # fill in real values
npm run dev            # tsx watch, http://localhost:8081
```

Scripts: `dev`, `build`, `start`, `typecheck`, `lint`, `lint:fix`, `test`, `test:watch`.

The test suite runs fully offline — Supabase, the auth provider and n8n are all
replaced by in-memory fakes (`tests/helpers/fakes.ts`).

## Environment

All variables are validated with Zod at boot (`src/config/env.ts`); the process
exits instead of starting half-configured. See `.env.example` for the full list.

| Variable | Notes |
| --- | --- |
| `NODE_ENV`, `PORT`, `LOG_LEVEL` | Runtime basics |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server-side only |
| `AUTH_PROVIDER` | `supabase` or `campuspe-jwt` |
| `CAMPUSPE_JWT_SECRET` / `_ISSUER` / `_AUDIENCE` | Required when `AUTH_PROVIDER=campuspe-jwt` |
| `AUTH_OTP_PEPPER` | Backend-only HMAC pepper for WhatsApp OTP and reset-token hashes |
| `AUTH_OTP_TTL_SECONDS`, `AUTH_OTP_MAX_ATTEMPTS`, `AUTH_OTP_RESEND_COOLDOWN_SECONDS` | WhatsApp OTP expiry, attempt, and resend controls |
| `AUTH_RESET_TOKEN_TTL_SECONDS` | Short-lived password reset authorization TTL |
| `AUTH_OTP_NUMBER_RATE_LIMIT_PER_HOUR`, `AUTH_OTP_IP_RATE_LIMIT_PER_HOUR` | DB-backed OTP request limits |
| `N8N_BASE_URL`, `N8N_AUTO_APPLY_WEBHOOK_PATH` | Defaults to `/webhook/campuspe/student-auto-apply` |
| `N8N_AUTO_APPLY_SIGNING_SECRET` | ≥ 32 chars, HMAC key reused for n8n callbacks and internal apply endpoints |
| `N8N_REQUEST_TIMEOUT_MS` | Hard timeout for the quick n8n acknowledgement call; default 15000 |
| `CORS_ALLOWED_ORIGINS` | Comma separated; `*` is rejected in production |
| `AUTO_APPLY_MAX_CONCURRENT_RUNS_PER_STUDENT` | Concurrency guard |
| `AUTO_APPLY_REQUIRE_PROFILE_READINESS` | Blocks runs for incomplete profiles |
| `AUTO_APPLY_STALE_TIMEOUT_MS` | Active request stale guard; default 7200000 |
| `BROWSER_AUTO_SUBMIT_ENABLED` | Enables the Playwright browser executor |
| `BROWSER_AUTO_SUBMIT_DRY_RUN` | When true, returns `needs_review` instead of submitting |
| `BROWSER_AUTO_SUBMIT_CHROME_EXECUTABLE_PATH` | Chrome/Chromium path used by `playwright-core` |
| `BROWSER_AUTO_SUBMIT_TIMEOUT_MS` | Browser operation timeout |
| `WHATSAPP_NOTIFICATIONS_ENABLED` | Sends submitted-application WhatsApp notifications when true |
| `WABB_BASE_URL`, `WABB_API_KEY`, `WABB_TIMEOUT_MS` | Backend-only WABB provider config |

## API

Except for `/api/auth/*`, `/api/*` routes require
`Authorization: Bearer <token>`. Responses are frontend-normalized; errors are
always `{ success: false, code, message }` with no stack traces, SQL text or
upstream detail.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness |
| GET | `/ready` | Readiness |
| POST | `/api/auto-apply/start` | Start a run (optional `Idempotency-Key` header) |
| POST | `/api/auth/signup` | Create Supabase-backed account and send WhatsApp verification OTP |
| POST | `/api/auth/signup/verify-whatsapp` | Verify signup WhatsApp OTP |
| POST | `/api/auth/signup/resend-whatsapp` | Re-send signup WhatsApp OTP with cooldown/rate limits |
| POST | `/api/auth/signin` | Sign in using email or verified WhatsApp number plus password |
| POST | `/api/auth/forgot-password/request` | Request generic WhatsApp password-reset OTP |
| POST | `/api/auth/forgot-password/verify` | Verify reset OTP and issue short-lived reset authorization |
| POST | `/api/auth/forgot-password/reset` | Update Supabase Auth password and invalidate reset authorization |
| POST | `/api/auto-apply/requests/:requestId/cancel` | Stop one queued/running run |
| GET | `/api/auto-apply/settings` | Read the student's settings |
| PUT | `/api/auto-apply/settings` | Update the student's settings |
| GET | `/api/auto-apply/requests/:requestId` | Status of one run (own runs only) |
| GET | `/api/applications` | Paginated applications (own only) |
| GET | `/api/applications/:id` | One application (own only) |
| GET | `/api/jobs` | Browse active, non-expired jobs |
| GET | `/api/jobs/:id` | Read one active, non-expired job |
| POST | `/internal/n8n/campuspe-direct-apply` | Signed n8n-only CampusPe-owned apply path |
| POST | `/internal/n8n/supported-ats-apply` | Signed n8n-only supported ATS apply path |
| POST | `/internal/n8n/browser-auto-submit` | Signed n8n-only browser auto-submit apply path |
| POST | `/internal/n8n/notifications/application-submitted` | Signed n8n-only submitted WhatsApp notification path |
| POST | `/internal/n8n/auto-apply/request-state` | Signed n8n-only active/cancelled state check |

`POST /api/auto-apply/start` accepts optional per-run overrides
(`match_threshold`, `max_applications`, `preferred_locations`, `employment_types`,
`remote_preference`, `minimum_salary`). A `student_id` in the body is **rejected**
— the student is always resolved from the verified token.

`POST /api/auto-apply/start` does not wait for the n8n workflow to finish.
Success response is `202 Accepted`:

```json
{
  "success": true,
  "request_id": "…uuid…",
  "status": "queued"
}
```

The frontend should poll `GET /api/auto-apply/requests/:requestId` until
`status` is `completed`, `partial_success`, `failed` or `cancelled`.

Canonical request lifecycle:

```text
queued → running → completed
queued → running → failed
queued → running → cancelled
```

`created` is reserved by the type system for older/alternate flows.
`partial_success` is terminal and treated like completed-with-notes. Terminal
statuses are `completed`, `partial_success`, `failed`, and `cancelled`.

Status response:

```json
{
  "success": true,
  "request_id": "…uuid…",
  "status": "queued",
  "started_at": "2026-01-01T10:00:00.000Z",
  "finished_at": null,
  "summary": null
}
```

### Stop Auto Apply

`POST /api/auto-apply/requests/:requestId/cancel` stops only the current run.
It does not disable the student's Auto Apply preference and it does not undo
applications already submitted.

Behavior:

- `queued` or `running` requests transition to `cancelled` with `finished_at`.
- already `cancelled` requests replay successfully.
- already `completed`, `partial_success`, or `failed` requests are returned in
  their actual state and are not overwritten.
- ownership is enforced exactly like the status route; another student's request
  returns `404`.

The update is conditional on the request still being active, so a completion
that races with cancellation cannot be overwritten incorrectly.

### Browser Auto Submit

`POST /internal/n8n/browser-auto-submit` uses the same HMAC headers as the
other internal n8n endpoints. The backend re-reads the student, job, and Auto
Apply request before any browser work starts. It rejects inactive/expired jobs,
cancelled runs, non-public URLs, and known blockers such as CAPTCHA, login, MFA
or assessments.

The executor uses `playwright-core` with a Chrome/Chromium binary supplied by
`BROWSER_AUTO_SUBMIT_CHROME_EXECUTABLE_PATH`. It only returns
`submitted=true` after detecting confirmation evidence such as a thank-you or
application-received page. If confirmation is ambiguous, the persisted outcome
is `needs_review` or `failed`, never `submitted`.

Keep `BROWSER_AUTO_SUBMIT_DRY_RUN=true` until a controlled staging test is
approved. Dry-run returns `needs_review` with `browser_executor_dry_run`.

### WhatsApp Notifications

Submitted-application WhatsApp notifications are sent through:

```text
POST /internal/n8n/notifications/application-submitted
```

The endpoint verifies HMAC, checks that the application row is already
`status='submitted'` and `submitted=true`, then sends a WABB WhatsApp message.
Delivery failure is recorded separately and never changes the submitted
application status.

Create this table before enabling WhatsApp notifications:

```sql
create table if not exists public.campuspe_application_notifications (
  notification_key text primary key,
  application_key text not null,
  student_id text not null,
  channel text not null,
  event text not null,
  status text not null,
  provider text,
  recipient_phone text,
  message text,
  provider_message_id text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists campuspe_application_notifications_application_idx
  on public.campuspe_application_notifications (application_key);
```

### Stale Active Requests

There is no background scheduler. When the backend sees an active request during
start/status/internal-state checks, it compares `started_at` with
`AUTO_APPLY_STALE_TIMEOUT_MS`. If the timeout has elapsed, the request is
transitioned to `failed` with error code `AUTO_APPLY_STALE_TIMEOUT`.

This is a backend guard against lost callbacks. The frontend never marks a run
failed merely because polling took too long.

## Jobs API

n8n job aggregation populates `public.campuspe_jobs` asynchronously. The
frontend must browse jobs through this backend; opening `/jobs` must not call or
trigger n8n.

All Jobs API routes require `Authorization: Bearer <token>`. Jobs are not
student-private, but the product currently exposes them only to authenticated
CampusPe students.

### `GET /api/jobs`

Returns active jobs where `is_active = true` and `expires_at` is either `NULL`
or in the future. Pagination is done in PostgreSQL with an exact matching count;
the backend does not fetch every job into memory.

Supported query parameters:

| Parameter | Notes |
| --- | --- |
| `page` | Default `1`, minimum `1` |
| `limit` | Default `20`, maximum `100` |
| `search` | Case-insensitive match across title, company, description, role/category fields |
| `city`, `state`, `country`, `location` | Case-insensitive location filters |
| `remote_status` | `remote`, `hybrid`, or `onsite` |
| `employment_type` | String filter; historical values are not rejected |
| `role_category`, `department`, `category` | Optional category filters |
| `experience_max` | Includes jobs with `experience_min <= value` or unknown experience |
| `minimum_salary` | Compares stored numeric salary bounds only; no currency/period normalization |
| `skills` | Comma-separated overlap filter, e.g. `skills=react,typescript` |
| `sort` | `newest` default, `oldest`, `quality`, `company`, `title` |

Examples:

```text
GET /api/jobs
GET /api/jobs?page=1&limit=20
GET /api/jobs?search=frontend
GET /api/jobs?city=Bengaluru
GET /api/jobs?remote_status=remote
GET /api/jobs?employment_type=internship
GET /api/jobs?search=react&remote_status=remote&sort=newest
```

List response:

```json
{
  "success": true,
  "jobs": [
    {
      "id": 123,
      "job_id": "source-job-id",
      "dedupe_key": "greenhouse:stripe:frontend",
      "company_name": "Stripe",
      "title": "Frontend Engineer",
      "description_excerpt": "Build frontend systems...",
      "city": "Bengaluru",
      "remote_status": "remote",
      "employment_type": "full_time",
      "salary_min": null,
      "salary_max": null,
      "quality_score": 91,
      "apply_supported": true,
      "campuspe_direct": false
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 6105,
    "total_pages": 306,
    "has_next": true,
    "has_previous": false
  }
}
```

List items intentionally exclude `raw_payload`, full descriptions and large
debug metadata.

### `GET /api/jobs/:id`

Looks up by the primary database `id`. Missing jobs return `404 JOB_NOT_FOUND`.
Inactive or expired jobs return `410 JOB_NO_LONGER_AVAILABLE`.

Detail responses include the full safe job object, including description,
requirements, eligibility fields and nullable blocker fields. They never expose
`raw_payload`.

`quality_score` is a job enrichment/data-quality score. It is not a personalized
student match score. Personalized recommendations should use a separate
matching contract.

## n8n contract

### Trigger

`POST {N8N_BASE_URL}{N8N_AUTO_APPLY_WEBHOOK_PATH}` with body:

```json
{
  "student_id": "…", "auto_apply": true, "match_threshold": 75,
  "max_applications": 10, "preferred_locations": ["Pune"],
  "employment_types": ["full_time"], "remote_preference": "any",
  "minimum_salary": 600000, "request_id": "…uuid…"
}
```

n8n must acknowledge quickly and continue the workflow asynchronously:

```json
{
  "accepted": true,
  "request_id": "…uuid…"
}
```

The backend validates this acknowledgement only. The final workflow result must
not be returned from the trigger call.

Headers:

| Header | Value |
| --- | --- |
| `X-CampusPe-Timestamp` | Unix seconds at send time |
| `X-CampusPe-Request-Id` | `request_id` |
| `X-CampusPe-Signature` | lowercase hex HMAC-SHA256 |

Signing input is the **raw serialized body**, so the exact bytes sent are signed:

```
signature = HMAC_SHA256(N8N_AUTO_APPLY_SIGNING_SECRET,
                        `${timestamp}.${request_id}.${rawJsonBody}`)
```

n8n must recompute over the raw body, compare in constant time, and reject
invalid or stale signatures. Timestamps older than
`SIGNATURE_MAX_AGE_SECONDS` (300s) are rejected to defeat replay.

### Supported ATS Apply

The Supported ATS branch calls:

```text
POST /internal/n8n/supported-ats-apply
```

with the same HMAC headers and raw-body signing contract as CampusPe Direct
Apply. In n8n, set:

```text
CAMPUSPE_SUPPORTED_ATS_APPLY_URL=https://<backend-public-url>/internal/n8n/supported-ats-apply
```

For local n8n Cloud testing, `<backend-public-url>` must be the current ngrok
URL for this backend, not `localhost`.

The endpoint re-reads the student and job from Supabase, checks active/expiry
state, blocks CAPTCHA/login/MFA/assessment cases, and prevents duplicate
applications through the existing `campuspe_applications` model. It never
trusts `source_platform` alone as proof that a provider can be submitted.

Current production behavior is intentionally conservative: no Greenhouse,
Lever, Ashby, or SmartRecruiters adapter is configured until verified provider
credentials, IDs, form metadata, required-question handling, and resume handling
are available. Those providers may be detected from current job metadata, but
detected is not the same as submittable. Non-submittable jobs return controlled
`needs_review` or `manual_action_required`; `submitted=true` is only returned
from a configured provider adapter that confirms the external ATS accepted the
application.

The n8n acknowledgement is schema-validated (`src/schemas/n8n.schema.ts`) and
its `request_id` must match the one we sent; anything else becomes a safe
`N8N_INVALID_RESPONSE` error. **Failed calls are not retried automatically** —
Auto Apply has real side effects and n8n idempotency is not yet proven.

### Completion callback

n8n reports the final result to:

`POST /internal/n8n/auto-apply/result`

`POST /internal/n8n/auto-apply/callback` is registered as a compatibility alias
to avoid older n8n variable values returning `404`, but `/result` is the
canonical callback path.

Use the same headers and signing input:

```
signature = HMAC_SHA256(N8N_AUTO_APPLY_SIGNING_SECRET,
                        `${timestamp}.${request_id}.${rawJsonBody}`)
```

Accepted body shape:

```json
{
  "success": true,
  "completed_with_errors": false,
  "request_id": "…uuid…",
  "student_id": "…",
  "started_at": "2026-01-01T10:00:00.000Z",
  "finished_at": "2026-01-01T10:02:00.000Z",
  "jobs_checked": 200,
  "eligible_jobs": 100,
  "above_threshold": 20,
  "queued": 10,
  "attempted": 10,
  "submitted": 7,
  "manual_action_required": 1,
  "needs_review": 1,
  "failed": 1,
  "already_applied": 2,
  "applications": []
}
```

Callback verification checks signature, timestamp freshness, header/body
`request_id` match, request existence, student ownership and terminal replay
safety. Result mapping is:

| Callback flags | Request status |
| --- | --- |
| `success=true`, `completed_with_errors=false` | `completed` |
| `success=true`, `completed_with_errors=true` | `partial_success` |
| `success=false` | `failed` |

Duplicate identical terminal callbacks are idempotent. Conflicting callbacks for
an already-terminal request are rejected and audited.

If a delayed callback arrives after the student cancelled the request, the
backend keeps the request `cancelled` and returns a safe idempotent response.
Applications truthfully written before cancellation remain in
`campuspe_applications`.

### n8n Cancellation Check

Before each application attempt, n8n should call:

```text
POST /internal/n8n/auto-apply/request-state
```

using the same HMAC raw-body signing contract. Configure:

```text
CAMPUSPE_BACKEND_REQUEST_STATE_URL=https://<backend-public-url>/internal/n8n/auto-apply/request-state
```

If the response is not active, n8n skips starting that application attempt and
continues the loop toward aggregation/callback.

## Request state machine

Allowed statuses: `created`, `queued`, `running`, `completed`,
`partial_success`, `failed`, `cancelled`.

Current V1 flow creates requests as `queued`; n8n later completes them through
the callback. Valid transitions are:

| From | To |
| --- | --- |
| `created` | `queued`, `failed`, `cancelled` |
| `queued` | `running`, `completed`, `partial_success`, `failed`, `cancelled` |
| `running` | `completed`, `partial_success`, `failed`, `cancelled` |

No frontend cancel API is exposed. `cancelled` is reserved for a future design
that can actually stop an active n8n execution.

## Safety guarantees

- `student_id` is never taken from the client; it is resolved from the token subject.
- Every request/application query is scoped by the authenticated `student_id`;
  another student's row returns `404`, not `403` (no existence leak).
- Auto Apply must be enabled both on the student record and in settings.
- Profile readiness is checked before a run when enabled.
- `Idempotency-Key` replays return the original run instead of applying twice.
- One in-flight run per student; extra attempts get `409 RUN_ALREADY_ACTIVE`.
- Logs redact authorization headers, cookies, signatures, tokens, secrets and resume text.
- JWT verification pins HS256 and rejects `none`/algorithm downgrades.

Out of scope by design: CAPTCHA/MFA/login bypass, fabricating employer answers,
assuming an ATS is safe to auto-submit based on its name.

## Layout

```
src/
  app.ts server.ts container.ts
  auth/ clients/ config/ controllers/ middleware/
  repositories/ routes/ schemas/ security/ services/ types/ utils/
tests/
  helpers/ unit/ integration/
docs/database-contract.md
```

Database tables consumed by this service are documented in
[`docs/database-contract.md`](docs/database-contract.md). This service ships **no
migrations** and creates no schema — tables and RLS policies are owned elsewhere.
