# Authentication

## Frontend

The frontend uses Supabase Auth browser sessions. Authenticated API requests to the backend include:

```text
Authorization: Bearer <Supabase access token>
```

The frontend must never send a trusted `student_id` from the browser. Student identity is resolved by the backend from the verified token.

## Backend

The backend verifies the Supabase access token and maps the auth user to a CampusPe student record. Student-owned resources are scoped by backend-side student identity.

## n8n

n8n should not be called directly from the browser. Backend-to-n8n and n8n-to-backend messages should use signed requests where applicable.

