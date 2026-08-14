# CampusPe Student Auto Apply — Backend

Trusted gateway between the CampusPe frontend, Supabase/PostgreSQL and the existing
n8n **Student Auto Apply** workflow.

```
Student → CampusPe frontend → CampusPe backend → authenticate student
        → validate settings → generate request_id → sign request (HMAC-SHA256)
        → n8n webhook → n8n matching/application workflow → Supabase
        → backend status/results APIs → frontend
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
npm run dev            # tsx watch, http://localhost:8080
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
| `N8N_BASE_URL`, `N8N_AUTO_APPLY_WEBHOOK_PATH` | Defaults to `/webhook/campuspe/student-auto-apply` |
| `N8N_AUTO_APPLY_SIGNING_SECRET` | ≥ 32 chars, HMAC key |
| `N8N_REQUEST_TIMEOUT_MS` | Hard timeout for the webhook call |
| `CORS_ALLOWED_ORIGINS` | Comma separated; `*` is rejected in production |
| `AUTO_APPLY_MAX_RUNS_PER_HOUR` | Per-student rate limit |
| `AUTO_APPLY_MAX_CONCURRENT_RUNS_PER_STUDENT` | Concurrency guard |
| `AUTO_APPLY_REQUIRE_PROFILE_READINESS` | Blocks runs for incomplete profiles |

## API

All `/api/*` routes require `Authorization: Bearer <token>`. Responses are
frontend-normalized; errors are always `{ success: false, code, message }` with
no stack traces, SQL text or upstream detail.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness |
| GET | `/ready` | Readiness |
| POST | `/api/auto-apply/start` | Start a run (optional `Idempotency-Key` header) |
| GET | `/api/auto-apply/settings` | Read the student's settings |
| PUT | `/api/auto-apply/settings` | Update the student's settings |
| GET | `/api/auto-apply/requests/:requestId` | Status of one run (own runs only) |
| GET | `/api/applications` | Paginated applications (own only) |
| GET | `/api/applications/:id` | One application (own only) |

`POST /api/auto-apply/start` accepts optional per-run overrides
(`match_threshold`, `max_applications`, `preferred_locations`, `employment_types`,
`remote_preference`, `minimum_salary`). A `student_id` in the body is **rejected**
— the student is always resolved from the verified token.

Success shape:

```json
{
  "success": true,
  "request_id": "…uuid…",
  "status": "completed",
  "summary": {
    "jobs_matched": 12,
    "applications_submitted": 4,
    "applications_failed": 0,
    "manual_action_required": 1
  },
  "applications": [ … ]
}
```

## n8n contract

`POST {N8N_BASE_URL}{N8N_AUTO_APPLY_WEBHOOK_PATH}` with body:

```json
{
  "student_id": "…", "auto_apply": true, "match_threshold": 75,
  "max_applications": 10, "preferred_locations": ["Pune"],
  "employment_types": ["full_time"], "remote_preference": "any",
  "minimum_salary": 600000, "request_id": "…uuid…"
}
```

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
timestamps older than `SIGNATURE_MAX_AGE_SECONDS` (300s) to defeat replay.

The n8n response is schema-validated (`src/schemas/n8n.schema.ts`) and its
`request_id` must match the one we sent; anything else becomes a safe
`WORKFLOW_INVALID_RESPONSE` error. **Failed calls are not retried automatically**
— Auto Apply has real side effects and n8n idempotency is not yet proven.

## Safety guarantees

- `student_id` is never taken from the client; it is resolved from the token subject.
- Every request/application query is scoped by the authenticated `student_id`;
  another student's row returns `404`, not `403` (no existence leak).
- Auto Apply must be enabled both on the student record and in settings.
- Profile readiness is checked before a run when enabled.
- `Idempotency-Key` replays return the original run instead of applying twice.
- One in-flight run per student; extra attempts get `409 RUN_IN_PROGRESS`.
- Per-student hourly rate limit returns `429 RATE_LIMITED`.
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
