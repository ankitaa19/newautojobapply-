# API Overview

All protected frontend-facing backend routes require:

```text
Authorization: Bearer <Supabase access token>
```

## Jobs

```text
GET /api/jobs
GET /api/jobs/:id
```

Purpose: browse active, non-expired jobs from `campuspe_jobs`.

Supported list filters include:

- `page`
- `limit`
- `search`
- `city`
- `state`
- `country`
- `location`
- `remote_status`
- `employment_type`
- `role_category`
- `department`
- `category`
- `experience_max`
- `minimum_salary`
- `skills`
- `sort`

## Auto Apply

```text
POST /api/auto-apply/start
GET /api/auto-apply/requests/:requestId
GET /api/auto-apply/settings
PUT /api/auto-apply/settings
```

Purpose: start Auto Apply runs, poll run state, and manage per-student settings.

## Applications

```text
GET /api/applications
GET /api/applications/:id
```

Purpose: list/read student-owned application records.

## Health

```text
GET /health
GET /ready
```

