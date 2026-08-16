# Database Schema

This document summarizes the primary tables known from the project. It does not replace database migrations or Supabase schema inspection.

## `campuspe_students`

Purpose: canonical student profile and authentication mapping.

Used for:

- Mapping Supabase Auth user IDs to CampusPe student IDs.
- Profile readiness.
- Student preferences/profile data used by Auto Apply.

Relationship:

- One student can have one Auto Apply settings row.
- One student can have many Auto Apply requests.
- One student can have many application records.

## `campuspe_jobs`

Purpose: production source of truth for browsable jobs.

Written by:

- n8n Job Aggregation workflow.

Read by:

- Backend Jobs API.
- Frontend `/jobs` through the backend.

Important concepts:

- `dedupe_key` is the idempotency/upsert conflict key.
- `quality_score` is job-data quality, not student match score.
- `raw_payload` is internal/debug data and should not be exposed to student APIs.
- `NULL` means unknown when source data does not provide a value.

## `campuspe_auto_apply_settings`

Purpose: per-student Auto Apply preferences.

Examples:

- enabled flag
- match threshold
- max applications
- preferred locations
- employment types
- remote preference
- minimum salary

## `campuspe_auto_apply_requests`

Purpose: one row per Auto Apply run.

Used for:

- Request idempotency.
- Active-run concurrency guard.
- Polling status/results from the frontend.
- Storing terminal run summaries.

## `campuspe_applications`

Purpose: student application records produced by Auto Apply.

Written by:

- n8n Student Auto Apply workflow.

Read by:

- Backend Applications API.
- Frontend Applications pages through the backend.

