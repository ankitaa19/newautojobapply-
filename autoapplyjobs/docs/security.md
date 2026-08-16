# Security

## Supabase Auth

Frontend sessions use Supabase Auth. Backend routes verify access tokens and resolve the trusted student identity server-side.

## RLS

The backend uses server-side Supabase access and must scope queries manually. RLS should still deny unsafe direct browser access where policies are managed.

## Service-Role Secrecy

Never expose the Supabase service-role key to the browser or commit it to the repository.

Never commit:

- `.env`
- service role JWT
- Anthropic keys
- n8n secrets
- signing secrets
- passwords

## n8n Credentials

Store credentials in n8n credential storage or deployment secret stores. Workflow exports should not include usable secrets.

## Webhook Verification

Backend-to-n8n and n8n-to-backend calls should be signed where supported. Timestamped HMAC verification protects against tampering and replay.

## Logging Hygiene

Do not log:

- authorization headers
- cookies
- service-role tokens
- signing secrets
- resume text
- raw job payloads when they may contain sensitive source data

## `raw_payload`

`raw_payload` is useful for debugging ingestion, but it can contain unnecessary source data. It should not be returned by student-facing APIs.

