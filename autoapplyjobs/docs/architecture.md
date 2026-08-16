# Architecture

```text
Student Browser
      ↓
Next.js Frontend
      ↓
Fastify Backend
      ↓
Supabase Auth/Postgres
      ↑
      │
n8n Workflows
      ↓
External ATS / Apply Sites
      ↓
Anthropic enrichment where required
```

## Frontend

- Next.js
- TypeScript
- Authenticated Supabase session
- CampusPe dashboard
- Jobs page
- Auto Apply
- Applications
- Job Preferences
- Profile

The frontend uses browser-safe Supabase Auth and sends the student's Supabase access token to the backend.

## Backend

- Fastify
- TypeScript
- Supabase/PostgreSQL
- Supabase Auth verification
- Zod validation
- Pino logging
- Structured `AppError` handling
- Jobs API
- Auto Apply API
- Applications API
- Settings/preferences API

The backend is the trusted gateway. It owns server-side Supabase access and never exposes service-role credentials to the browser.

## Database

Supabase PostgreSQL stores students, jobs, settings, Auto Apply requests, and application records.

## n8n

n8n owns job aggregation, deterministic normalization/enrichment, optional Claude enrichment, Supabase job persistence, Student Auto Apply orchestration, and later notifications.

## Trust Boundaries

- Browser is untrusted and receives only browser-safe configuration.
- Backend verifies every request and scopes student-owned data.
- Supabase service-role access is server-side only.
- n8n credentials remain inside n8n or deployment secret stores.
- External job sources and ATS/apply sites are untrusted inputs.

