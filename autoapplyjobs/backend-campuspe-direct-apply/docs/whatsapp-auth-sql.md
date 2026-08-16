# WhatsApp Auth SQL

Run this manually in Supabase. Do not run the unique index until the duplicate audit returns no rows.

## 1. Duplicate audit first

Run this first. It is safe when `whatsapp_number` does not exist yet.

```sql
do $$
declare
  duplicate_count integer := 0;
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'campuspe_students'
      and column_name = 'whatsapp_number'
  ) then
    execute $audit$
      select count(*)
      from (
        select whatsapp_number
        from public.campuspe_students
        where whatsapp_number is not null
        group by whatsapp_number
        having count(*) > 1
      ) duplicates
    $audit$ into duplicate_count;

    if duplicate_count > 0 then
      raise exception 'Duplicate whatsapp_number values exist. Run the duplicate detail query after step 2 and resolve them before creating the unique index.';
    end if;
  else
    raise notice 'whatsapp_number does not exist yet; continue to step 2.';
  end if;
end $$;
```

## 2. Add nullable identity columns

```sql
alter table public.campuspe_students
  add column if not exists whatsapp_number text,
  add column if not exists whatsapp_verified_at timestamptz,
  add column if not exists whatsapp_opt_in boolean not null default false;
```

## 3. Rerun duplicate audit before uniqueness

```sql
select whatsapp_number, count(*)
from public.campuspe_students
where whatsapp_number is not null
group by whatsapp_number
having count(*) > 1;
```

If this returns rows, resolve them manually before continuing.

## 4. Add lookup and uniqueness indexes

```sql
create index if not exists campuspe_students_whatsapp_number_idx
  on public.campuspe_students (whatsapp_number)
  where whatsapp_number is not null;

create unique index if not exists campuspe_students_whatsapp_number_unique_idx
  on public.campuspe_students (whatsapp_number)
  where whatsapp_number is not null;
```

## 5. Add auth challenge table

```sql
create table if not exists public.campuspe_auth_challenges (
  id uuid primary key default gen_random_uuid(),
  student_id text,
  auth_user_id uuid,
  whatsapp_number text not null,
  purpose text not null check (purpose in ('signup_whatsapp_verification', 'password_reset')),
  otp_hash text not null,
  expires_at timestamptz not null,
  attempt_count integer not null default 0,
  max_attempts integer not null default 5,
  resend_available_at timestamptz not null,
  verified_at timestamptz,
  used_at timestamptz,
  superseded_at timestamptz,
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  reset_token_used_at timestamptz,
  request_ip_hash text,
  user_agent_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

## 6. Add auth challenge indexes

```sql
create unique index if not exists campuspe_auth_challenges_one_active_idx
  on public.campuspe_auth_challenges (whatsapp_number, purpose)
  where verified_at is null and used_at is null and superseded_at is null;

create unique index if not exists campuspe_auth_challenges_reset_token_hash_idx
  on public.campuspe_auth_challenges (reset_token_hash)
  where reset_token_hash is not null and reset_token_used_at is null;

create index if not exists campuspe_auth_challenges_lookup_idx
  on public.campuspe_auth_challenges (whatsapp_number, purpose, created_at desc);

create index if not exists campuspe_auth_challenges_expires_at_idx
  on public.campuspe_auth_challenges (expires_at);

create index if not exists campuspe_auth_challenges_ip_rate_idx
  on public.campuspe_auth_challenges (request_ip_hash, purpose, created_at desc);
```

## Controlled TEST_STUDENT_001 setup

Use one known WABB subscriber number. Replace the placeholder before running.

```sql
update public.campuspe_students
set
  whatsapp_number = '<DIGITS_ONLY_WABB_TEST_NUMBER>',
  whatsapp_verified_at = now(),
  whatsapp_opt_in = true
where student_id = 'TEST_STUDENT_001';
```

To reset the controlled test identity:

```sql
update public.campuspe_students
set
  whatsapp_number = null,
  whatsapp_verified_at = null,
  whatsapp_opt_in = false
where student_id = 'TEST_STUDENT_001';
```
