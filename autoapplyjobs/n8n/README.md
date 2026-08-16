# CampusPe n8n Workflows

This directory documents the n8n workflow layer for CampusPe Auto Apply.

Current n8n instance:

```text
N8N_BASE_URL=https://campuspeadmin.app.n8n.cloud
```

No credentials, API keys, JWTs, service-role tokens, signing secrets, or live webhook URLs should be committed here.

## Directory Layout

```text
n8n/
├── README.md
├── workflows/
├── docs/
└── examples/
```

## Workflow Exports

Expected workflow exports, once supplied from n8n:

- `workflows/job-aggregation.json`
- `workflows/student-auto-apply.json`
- `workflows/notifications.json`

These exports are not currently present in this repository. Do not create synthetic workflow JSON. Export the real workflows from n8n and place them in `workflows/` when ready.

## Current Workflow Responsibilities

- Job Aggregation: fetch external job sources, map raw jobs, normalize, enrich, validate, and upsert into Supabase `public.campuspe_jobs`.
- Student Auto Apply: receive backend Auto Apply requests, load eligible jobs, match student profiles, apply where permitted, write `campuspe_applications`, and report status back.
- Notifications: planned later for student-facing status updates.

Supabase `campuspe_jobs` is the production source of truth for jobs. n8n Data Tables used during development are legacy/deprecated persistence and should not be described as the final jobs database.

## Credentials

Credential names and purposes are documented in [docs/credentials.md](docs/credentials.md). Store actual secrets only in n8n credentials or deployment secret stores.

