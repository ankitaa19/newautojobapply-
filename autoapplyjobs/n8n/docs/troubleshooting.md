# n8n Troubleshooting

## Data Table Upsert Router Error

Symptom:

```text
Data Table update/upsert internal n8n router error
```

Fix:

- Treat n8n Data Tables as legacy/deprecated job persistence.
- Write production jobs to Supabase `public.campuspe_jobs`.
- Use Supabase REST upsert with `on_conflict=dedupe_key`.

## Undefined JSON Error

Symptom:

```text
Cannot read properties of undefined (reading 'json')
```

Fix:

- Check each node input path.
- Ensure the previous node actually emits items.
- Avoid assuming `$json` exists inside expressions fed by empty branches.
- Add explicit empty-input handling after split/parse/filter nodes.

## Data Table Array/String Mismatch

Symptom:

```text
unexpected array input
```

Fix:

- Ensure fields expected as strings are serialized or mapped to a scalar.
- Ensure fields expected as arrays remain arrays before Supabase upsert.
- Do not flatten arrays like `skills`, `education`, `eligible_courses`, or `eligible_branches` unless the target field is text.

## Supabase Wrong REST URL

Symptom:

```text
404 requested path is invalid
```

Correct path form:

```text
/rest/v1/campuspe_jobs
```

Do not send REST writes to the Studio URL or a project dashboard URL.

## Empty Supabase POST Body

Symptom:

```text
PGRST102: Empty or invalid json
```

Fix:

- Ensure the HTTP Request node sends a JSON object or array body.
- Confirm expressions resolve before the request is sent.
- Confirm `Content-Type: application/json`.

## Leading Equals in Expression Output

Symptom bad value:

```text
=greenhouse:123
```

Fix:

- The body expression should return an object, not literal strings prefixed with `=`.
- In n8n, use expression mode for the whole JSON body or individual fields correctly.
- Inspect the final request body before sending to Supabase.

## Supported ATS Returns `needs_review`

Fix:

- Confirm `CAMPUSPE_SUPPORTED_ATS_APPLY_URL` points to the public backend URL,
  for example the current ngrok URL during local n8n Cloud testing.
- Confirm the `Supported ATS Apply` HTTP node sends a raw body equal to the
  exact string signed by `Sign Supported ATS Apply Request`.
- Confirm these headers are present:
  `x-campuspe-timestamp`, `x-campuspe-request-id`, `x-campuspe-signature`.
- Confirm the row in `campuspe_jobs` has `apply_supported = true`; provider
  names or URLs alone are not enough.
- Confirm the job does not have blocker flags:
  `requires_login`, `requires_mfa`, `has_captcha`, `has_assessment`.
- Confirm a real backend provider adapter and provider credentials exist.
  Without those, detected Greenhouse/Lever/Ashby rows intentionally return
  `needs_review` instead of fake submission success.

## Supported ATS Returns `manual_action_required`

The backend re-checks stored blocker fields. CAPTCHA, login, MFA, and employer
assessment flags are never bypassed. Fixing this requires a student/manual flow,
not an ATS adapter shortcut.
