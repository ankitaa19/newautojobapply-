# n8n Architecture

## Job Pipeline

```text
ATS / Company Job Sources
        ↓
n8n Job Aggregation
        ↓
Raw Job Mapping
        ↓
Normalize Job
        ↓
Deterministic Enrichment
        ↓
AI Enrichment when required
        ↓
Finalize Enrichment
        ↓
Valid Job?
        ↓
Supabase Upsert Job
        ↓
public.campuspe_jobs
        ↓
Backend GET /api/jobs
        ↓
Frontend /jobs
```

`public.campuspe_jobs` is the production source of truth for browsable jobs. n8n Data Tables are legacy/deprecated persistence.

## Auto Apply Pipeline

```text
Student
   ↓
Auto Apply Settings
   ↓
Fastify Backend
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
Backend status/callback
   ↓
Frontend Applications
```

The frontend never calls n8n directly. Browser traffic goes through the backend using the student's authenticated Supabase session.

## Supported ATS Apply

Supported ATS Apply remains an n8n branch, but the CampusPe backend is the
trusted integration layer:

```text
n8n ATS Build Request
        ↓
Sign Supported ATS Apply Request
        ↓
POST /internal/n8n/supported-ats-apply
        ↓
Backend validates student/job/dedup/blockers
        ↓
Configured provider adapter, when one exists
        ↓
Controlled normalized outcome
        ↓
Normalize Application Record
        ↓
campuspe_applications
```

Provider detection is separate from provider submission. A Greenhouse, Lever,
Ashby, or SmartRecruiters URL can identify a likely provider, but it does not
prove the job can be submitted safely. The backend returns `submitted=true`
only when a configured adapter confirms the external ATS accepted the
application. Otherwise the workflow receives `needs_review`,
`manual_action_required`, or `failed`.

## Trust Boundaries

- Browser: holds only browser-safe Supabase session tokens.
- Backend: verifies Supabase access tokens and owns service-role Supabase access.
- n8n: owns workflow credentials for external sources, enrichment, and server-side Supabase writes.
- External ATS/apply sites: untrusted external systems.
