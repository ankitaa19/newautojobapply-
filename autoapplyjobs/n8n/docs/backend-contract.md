# Backend Contract for n8n

## Jobs API Used by Frontend

The frontend reads jobs through the backend, not through n8n or direct Supabase calls.

```text
GET /api/jobs
GET /api/jobs/:id
```

Authentication:

```text
Authorization: Bearer <Supabase access token>
```

The Jobs API returns active, non-expired jobs from `public.campuspe_jobs`.

## Auto Apply Trigger

Backend-to-n8n trigger details must match the exported production workflow.

Known configuration:

```text
N8N_BASE_URL=https://campuspeadmin.app.n8n.cloud
N8N_AUTO_APPLY_WEBHOOK_PATH=<confirm from production webhook node>
```

Do not invent webhook paths in docs or code.

## Callback Contract

The backend has signed callback support in code, but the exact workflow callback path and payload should be confirmed from the exported workflow before this document is treated as final.

TODO:

- Confirm callback URL used by n8n.
- Confirm callback payload fields.
- Confirm retry behavior.
- Confirm idempotent replay behavior for terminal callbacks.

## Supported ATS Apply

The Supported ATS branch calls the CampusPe backend, not an ATS directly:

```text
POST /internal/n8n/supported-ats-apply
```

n8n variable:

```text
CAMPUSPE_SUPPORTED_ATS_APPLY_URL=https://<backend-public-url>/internal/n8n/supported-ats-apply
```

For local n8n Cloud testing, use the current ngrok backend URL. Do not use
`localhost` from n8n Cloud.

Authentication uses the same HMAC contract as CampusPe Direct Apply and the
callback:

```text
rawBody = JSON.stringify(request_body)
signature = HMAC_SHA256(N8N_AUTO_APPLY_SIGNING_SECRET,
                        `${timestamp}.${request_id}.${rawBody}`)
```

Headers:

```text
content-type: application/json
x-campuspe-timestamp: <unix seconds>
x-campuspe-request-id: <request_id>
x-campuspe-signature: <hex hmac>
```

The HTTP node must send `rawBody` as a raw body, not re-serialize JSON after
signing.

Current controlled response statuses:

- `submitted`
- `already_applied`
- `needs_review`
- `manual_action_required`
- `failed`

`unsupported` is not persisted as a separate status; unsupported or
unconfigured providers are mapped to `needs_review`.

## Request State / Cancellation Check

Before each application attempt, the workflow calls:

```text
POST /internal/n8n/auto-apply/request-state
```

n8n variable:

```text
CAMPUSPE_BACKEND_REQUEST_STATE_URL=https://<backend-public-url>/internal/n8n/auto-apply/request-state
```

The request body is:

```json
{
  "request_id": "<auto apply request id>",
  "student_id": "<student id>"
}
```

Use the same HMAC headers and raw-body signing contract as callbacks and apply
endpoints. The backend returns:

```json
{
  "success": true,
  "request_id": "<id>",
  "student_id": "<student id>",
  "status": "running",
  "active": true,
  "terminal": false,
  "cancelled": false,
  "finished_at": null
}
```

If `active` is not `true`, the workflow must not start a new application
attempt for that item. Cancellation does not undo any application already
submitted before the cancellation was observed.

Canonical callback path:

```text
POST /internal/n8n/auto-apply/result
```

The backend also accepts `/internal/n8n/auto-apply/callback` as a compatibility
alias for older n8n variable values, but new configuration should use
`/result`.
