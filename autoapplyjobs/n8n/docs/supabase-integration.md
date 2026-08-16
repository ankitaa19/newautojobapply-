# Supabase Integration

## Jobs Source of Truth

`public.campuspe_jobs` is the production source of truth for jobs.

n8n Data Tables previously used for jobs are legacy/deprecated persistence. They are not the final database for frontend `/jobs`.

## Job Upsert

Conceptual REST endpoint:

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

`dedupe_key` is the idempotency/conflict key.

## Security

- Store service-role access only in secure n8n credentials.
- Never commit service-role JWTs.
- Never expose service-role keys through frontend `NEXT_PUBLIC_*` variables.
- Prefer explicit field mappings over `select *` or broad payload forwarding.
- Treat `raw_payload` as sensitive/debug data.

