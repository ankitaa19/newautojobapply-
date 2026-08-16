# Student Auto Apply Workflow

## Current Status

Implemented foundation:

- Backend Auto Apply request API.
- Backend request persistence and idempotency handling.
- Backend settings/preferences API.
- Backend Applications API.
- Supabase tables for students, settings, requests, applications, and jobs.

Still being finalized:

- Full n8n student-job matching.
- Complete application execution.
- Final callback/status contract from n8n to backend.
- Production webhook path confirmation.

## Intended Flow

```text
Student
   ↓
Auto Apply Settings
   ↓
Backend
   ↓
n8n Auto Apply webhook
   ↓
Load eligible jobs
   ↓
Match student to jobs
   ↓
Apply where permitted
   ↓
campuspe_applications
   ↓
status/callback
   ↓
Frontend Applications
```

## Implemented

- Frontend starts Auto Apply through the backend.
- Backend authenticates the student with Supabase Auth.
- Backend validates settings and profile readiness.
- Backend creates an Auto Apply request row.
- Backend signs n8n trigger requests.
- Frontend polls backend request status.

## Planned / TODO

- Confirm production n8n webhook path:

```text
N8N_AUTO_APPLY_WEBHOOK_PATH=<confirm from production webhook node>
```

- Confirm final callback path and payload from the exported workflow.
- Implement complete matching and application execution in n8n.
- Ensure workflow writes `campuspe_applications` with stable identifiers.
- Ensure callback updates `campuspe_auto_apply_requests` safely and idempotently.

## Supported ATS Apply Branch

The current workflow keeps Supported ATS Apply as a real branch:

```text
Determine Application Method
  → Route Application
  → ATS Build Request
  → Sign Supported ATS Apply Request
  → Supported ATS Apply
  → ATS Normalize Result
  → Normalize Application Record
  → Save Application Result
```

`ATS Build Request` passes only values already available from the queue and
student profile. It includes `source_job_id`, `provider_hint`, and
`screening_questions` when present, but it does not invent `application_url` or
provider certainty.

`Supported ATS Apply` must use:

```text
CAMPUSPE_SUPPORTED_ATS_APPLY_URL=https://<backend-public-url>/internal/n8n/supported-ats-apply
```

Use the same HMAC signing variable as the rest of Auto Apply:

```text
N8N_AUTO_APPLY_SIGNING_SECRET
```

The backend re-reads the student and job from Supabase and never treats
`source_platform` alone as proof that a real application can be submitted.
When provider-specific credentials, IDs, form metadata, resume handling, or
required answers are missing, the endpoint returns a controlled
`needs_review` or `manual_action_required` result. It returns `submitted=true`
only after a configured provider adapter reports that the external ATS accepted
the application.

## Cancellation Handling

The workflow checks backend request state before each application attempt:

```text
Loop Over Jobs
  → Sign Request State Check
  → Check Request Still Active
  → Apply Request State Decision
  → Request Still Active?
```

If the backend returns `active: true`, the workflow continues to
`Determine Application Method`. If the backend returns `cancelled: true` or any
non-active state, the workflow skips starting a new application attempt and
continues the batch loop.

This does not force-stop an already-sent external HTTP request and does not undo
applications already submitted. It only prevents additional applications after
cancellation is observed.
