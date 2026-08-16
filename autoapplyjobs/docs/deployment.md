# Deployment

## Frontend

Deploy the Next.js frontend with only browser-safe environment variables.

Required conceptually:

```bash
NEXT_PUBLIC_API_BASE_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

## Backend

Deploy the Fastify backend with server-side environment variables.

Required conceptually:

```bash
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
N8N_BASE_URL=https://campuspeadmin.app.n8n.cloud
N8N_AUTO_APPLY_WEBHOOK_PATH=
N8N_AUTO_APPLY_SIGNING_SECRET=
```

Use a production `CORS_ALLOWED_ORIGINS` value matching the deployed frontend.

## n8n

Import real exported workflow JSON into n8n. Do not deploy placeholder workflows. Configure credentials inside n8n, not in repository files.

## Database

Supabase PostgreSQL schema and policies should be managed through the separate database/migration process.

