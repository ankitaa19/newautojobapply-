# CampusPe Student Auto Apply Frontend

Production-oriented Next.js frontend for the CampusPe Student Auto Apply system.

## Stack

Next.js App Router, TypeScript, Tailwind CSS, shadcn-style UI primitives, Supabase Auth,
TanStack Query, React Hook Form, Zod, Sonner, Lucide React, Vitest, React Testing
Library and Playwright.

## Setup

```bash
cd autoapplyjobs/frontend
npm install
cp .env.example .env.local
npm run dev
```

Local app: `http://localhost:3000`

## Environment

Only public browser-safe values belong here:

```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8081
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
```

Never add `SUPABASE_SERVICE_ROLE_KEY`, n8n secrets, database credentials or HMAC
signing secrets to frontend env files.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run lint
npm run typecheck
npm run test
npm run test:watch
npm run test:e2e
npm run format
```

## Backend Contract Used

The frontend was typed from the existing backend:

- `GET /api/auto-apply/settings`
- `PUT /api/auto-apply/settings`
- `POST /api/auto-apply/start`
- `GET /api/auto-apply/requests/:requestId`
- `GET /api/applications`
- `GET /api/applications/:id`

All backend calls include `Authorization: Bearer <supabase_access_token>`.

## Auto Apply Lifecycle

1. Student clicks Start Auto Apply.
2. Frontend disables the button and sends `POST /api/auto-apply/start` with an
   `Idempotency-Key`.
3. Backend returns `202 Accepted` with `request_id` and `queued` status.
4. Frontend stores the active request id locally and polls
   `/api/auto-apply/requests/:requestId`.
5. Polling continues only while status is `created`, `queued` or `running`.
6. Polling stops at `completed`, `partial_success`, `failed` or `cancelled`.
7. Applications and dashboard data are read from the backend only.

The browser never calls n8n directly and never signs callback payloads.

Completed request IDs are retained separately from active request IDs so the UI
can show the last terminal result without continuing to treat it as an active
run.

## Pages

- `/login`
- `/dashboard`
- `/auto-apply`
- `/applications`
- `/applications/[id]`
- `/preferences`
- `/profile`
- `/settings`

Authenticated app routes are marked `noindex,nofollow`.

## Missing Backend Capabilities

The current backend does not expose these frontend-facing APIs:

- server-provided aggregate dashboard statistics; dashboard cards only label
  paginated data as recent
- current student profile detail endpoint
- profile/resume/education/skills update endpoints
- full profile/resume readiness endpoint
- authenticated current/latest Auto Apply request recovery endpoint
- pause/resume/cancel endpoint for running n8n workflows
- notification preferences endpoint

Cross-device/current-run recovery requires a backend endpoint that returns the
authenticated user's current/latest Auto Apply request.

The UI shows graceful unavailable states for these rather than faking persistence.

## Testing Strategy

Vitest covers typed API behavior, idempotency headers, auth-missing handling,
status rendering, Auto Apply polling status rules, duplicate start protection,
terminal failure UI, dashboard recent-count semantics and preference form
validation/save behavior.

Playwright uses mocked backend responses and a seeded Supabase browser session.
It does not contact production Supabase, real employers, n8n or real backend job
application workflows.
