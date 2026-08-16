# n8n Credentials

Document credential names and purposes only. Do not commit actual keys, JWTs, passwords, or signing secrets.

## Anthropic API Credential

Purpose: Claude enrichment when deterministic enrichment is insufficient.

Expected header:

```text
x-api-key
```

## Supabase Service Credential

Purpose: server-side job writes/upserts to Supabase REST.

Used for:

- Upserting into `public.campuspe_jobs`.
- Writing application/job execution records when a workflow is authorized to do so.

Required headers conceptually:

```text
apikey: <service role from secure credential>
Authorization: Bearer <service role from secure credential>
```

## Backend / n8n Signing Secret

Purpose: authenticate backend-to-n8n or n8n-to-backend messages.

Store only in backend environment variables and n8n credentials.

Current n8n variable name:

```text
N8N_AUTO_APPLY_SIGNING_SECRET
```

Used by:

- Verify Backend Auth
- Sign Request State Check
- Sign CampusPe Direct Apply Request
- Sign Supported ATS Apply Request
- Sign Browser Auto Submit Request
- Sign Submitted WhatsApp Notification
- Sign Callback Payload

## Supported ATS Backend URL

Purpose: tell n8n where to call the CampusPe backend for the Supported ATS
branch.

Store as an n8n Variable, not a credential:

```text
CAMPUSPE_SUPPORTED_ATS_APPLY_URL
```

Local n8n Cloud value:

```text
https://<current-ngrok-domain>/internal/n8n/supported-ats-apply
```

Production value:

```text
https://<production-backend-domain>/internal/n8n/supported-ats-apply
```

Do not store ATS provider API keys in the workflow JSON. Provider credentials
belong in the backend secret store once a provider adapter is actually
implemented.

## Browser Auto Submit Backend URL

Purpose: tell n8n where to call the CampusPe backend for the Browser Auto
Submit branch.

Store as an n8n Variable:

```text
CAMPUSPE_BROWSER_AUTO_SUBMIT_URL
```

Local n8n Cloud value:

```text
https://<current-ngrok-domain>/internal/n8n/browser-auto-submit
```

Production value:

```text
https://<production-backend-domain>/internal/n8n/browser-auto-submit
```

## Submitted WhatsApp Notification URL

Purpose: tell n8n where to call the CampusPe backend after a confirmed
submitted application. WABB secrets stay in backend environment variables, not
the workflow JSON.

Store as an n8n Variable:

```text
CAMPUSPE_WHATSAPP_NOTIFY_URL
```

Local n8n Cloud value:

```text
https://<current-ngrok-domain>/internal/n8n/notifications/application-submitted
```

Production value:

```text
https://<production-backend-domain>/internal/n8n/notifications/application-submitted
```

## Backend Request State URL

Purpose: let n8n check whether the current Auto Apply request is still active
before starting each new application attempt.

Store as an n8n Variable:

```text
CAMPUSPE_BACKEND_REQUEST_STATE_URL
```

Local n8n Cloud value:

```text
https://<current-ngrok-domain>/internal/n8n/auto-apply/request-state
```

Production value:

```text
https://<production-backend-domain>/internal/n8n/auto-apply/request-state
```

## Never Store in Repository

- Actual API keys.
- Actual JWTs.
- Supabase service-role tokens.
- Passwords.
- Signing secrets.
- Exported credentials embedded in workflow JSON.
