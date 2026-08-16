# Environment Variables

Do not commit real secrets.

## Backend

Conceptual backend variables:

```bash
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

N8N_BASE_URL=https://campuspeadmin.app.n8n.cloud
N8N_AUTO_APPLY_WEBHOOK_PATH=
N8N_AUTO_APPLY_SIGNING_SECRET=
N8N_REQUEST_TIMEOUT_MS=15000

CORS_ALLOWED_ORIGINS=http://localhost:3000
AUTO_APPLY_MAX_CONCURRENT_RUNS_PER_STUDENT=1
AUTO_APPLY_REQUIRE_PROFILE_READINESS=true
```

`N8N_AUTO_APPLY_WEBHOOK_PATH` must be confirmed from the production webhook node or exported workflow.

## Frontend

Frontend variables must be browser-safe only:

```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8081
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

Never expose `SUPABASE_SERVICE_ROLE_KEY` through `NEXT_PUBLIC_*`.

## n8n

Store actual values in n8n credentials or deployment secrets, not repository files.

