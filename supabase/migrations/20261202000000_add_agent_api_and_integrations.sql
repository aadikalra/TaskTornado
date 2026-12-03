-- TaskTornado Autonomous Agent API & Integration Infrastructure
-- Non-destructive, additive migration extending classes, homework, and tests
-- and introducing integration credentials, OAuth 2.1 PKCE, preferences,
-- calendar events, reminder rules, change tracking, activity logs, and webhooks.

begin;

-- ---------------------------------------------------------------------------
-- 1. Extend existing core academic tables additively
-- ---------------------------------------------------------------------------

-- 1a. classes: external sync metadata + optimistic concurrency version
alter table public.classes
  add column if not exists source_provider text not null default 'manual',
  add column if not exists external_id text,
  add column if not exists external_account_id text,
  add column if not exists external_url text,
  add column if not exists last_synced_at timestamptz,
  add column if not exists external_updated_at timestamptz,
  add column if not exists sync_status text not null default 'synced',
  add column if not exists version bigint not null default 1;

create unique index if not exists idx_classes_user_external_unique
  on public.classes (user_id, source_provider, coalesce(external_account_id, ''), external_id)
  where external_id is not null and source_provider is not null;

create index if not exists idx_classes_user_updated_at
  on public.classes (user_id, updated_at desc);

-- 1b. homework: assignment types, estimated minutes, personal notes,
--     explicit date/time/timezone representation, external sync metadata, version
alter table public.homework
  add column if not exists assignment_type text not null default 'homework',
  add column if not exists estimated_minutes integer check (estimated_minutes is null or (estimated_minutes >= 0 and estimated_minutes <= 10080)),
  add column if not exists personal_notes text,
  add column if not exists completed_at timestamptz,
  add column if not exists due_date_only boolean not null default true,
  add column if not exists due_date_local date,
  add column if not exists due_time_local time,
  add column if not exists due_timezone text,
  add column if not exists source_provider text not null default 'manual',
  add column if not exists external_id text,
  add column if not exists external_account_id text,
  add column if not exists external_course_id text,
  add column if not exists external_url text,
  add column if not exists last_synced_at timestamptz,
  add column if not exists external_updated_at timestamptz,
  add column if not exists sync_status text not null default 'synced',
  add column if not exists external_submission_status text not null default 'unknown',
  add column if not exists user_modified_at timestamptz,
  add column if not exists version bigint not null default 1;

-- Backfill due_date_local for existing rows safely where missing
update public.homework
set due_date_local = (due_date at time zone 'UTC')::date
where due_date_local is null and due_date is not null;

create unique index if not exists idx_homework_user_external_unique
  on public.homework (user_id, source_provider, coalesce(external_account_id, ''), external_id)
  where external_id is not null and source_provider is not null;

create index if not exists idx_homework_user_completed_due
  on public.homework (user_id, completed, due_date);

create index if not exists idx_homework_user_updated_at
  on public.homework (user_id, updated_at desc);

create index if not exists idx_homework_user_class_due
  on public.homework (user_id, class_id, due_date);

create index if not exists idx_homework_user_source_course
  on public.homework (user_id, source_provider, external_course_id)
  where external_course_id is not null;

-- 1c. tests (assessments): widen status check and add prep/topic/sync fields
alter table public.tests drop constraint if exists tests_status_check;
alter table public.tests
  add constraint tests_status_check
  check (status in ('upcoming', 'preparing', 'taken', 'completed', 'missed', 'postponed', 'cancelled', 'not_started', 'in_progress'));

alter table public.tests
  add column if not exists topics text[] not null default '{}',
  add column if not exists review_guide_links jsonb not null default '[]'::jsonb,
  add column if not exists preparation_status text not null default 'not_started' check (preparation_status in ('not_started', 'reviewing', 'practicing', 'ready', 'completed')),
  add column if not exists importance text not null default 'medium' check (importance in ('low', 'medium', 'high', 'critical')),
  add column if not exists date_confidence text not null default 'confirmed' check (date_confidence in ('confirmed', 'tentative')),
  add column if not exists all_day boolean not null default true,
  add column if not exists scheduled_timezone text,
  add column if not exists personal_notes text,
  add column if not exists source_provider text not null default 'manual',
  add column if not exists external_id text,
  add column if not exists external_account_id text,
  add column if not exists external_course_id text,
  add column if not exists external_url text,
  add column if not exists last_synced_at timestamptz,
  add column if not exists external_updated_at timestamptz,
  add column if not exists sync_status text not null default 'synced',
  add column if not exists user_modified_at timestamptz,
  add column if not exists version bigint not null default 1;

create unique index if not exists idx_tests_user_external_unique
  on public.tests (user_id, source_provider, coalesce(external_account_id, ''), external_id)
  where external_id is not null and source_provider is not null;

create index if not exists idx_tests_user_date_status
  on public.tests (user_id, test_date, status);

create index if not exists idx_tests_user_updated_at
  on public.tests (user_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 2. User preferences, calendar events, and reminder rules
-- ---------------------------------------------------------------------------

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'America/Los_Angeles',
  week_starts_on smallint not null default 1 check (week_starts_on between 0 and 6),
  date_format text not null default 'MMM d, yyyy',
  time_format text not null default '12h' check (time_format in ('12h', '24h')),
  reminder_preferences jsonb not null default '{"enabled":true,"delivery_mode":"external_agent","assignment_lead_minutes":[4320,1440,720,180,60,30,10,5,1],"assessment_evening_before":{"enabled":true,"local_time":"18:00"},"assessment_lead_days":[7,3,1],"quiet_hours":{"enabled":false,"start":"22:00","end":"07:00"}}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  title text not null,
  description text,
  personal_notes text,
  event_type text not null default 'personal' check (event_type in ('study_session', 'class_event', 'deadline', 'exam_prep', 'personal', 'school_event', 'other')),
  location text,
  color text,
  all_day boolean not null default false,
  start_date date not null,
  end_date date,
  start_time time,
  end_time time,
  start_at timestamptz not null,
  end_at timestamptz,
  timezone text not null default 'America/Los_Angeles',
  source_provider text not null default 'manual',
  external_id text,
  external_account_id text,
  external_url text,
  last_synced_at timestamptz,
  external_updated_at timestamptz,
  sync_status text not null default 'synced',
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_calendar_events_user_external_unique
  on public.calendar_events (user_id, source_provider, coalesce(external_account_id, ''), external_id)
  where external_id is not null and source_provider is not null;

create index if not exists idx_calendar_events_user_start_at
  on public.calendar_events (user_id, start_at);

create index if not exists idx_calendar_events_user_start_date
  on public.calendar_events (user_id, start_date);

create index if not exists idx_calendar_events_user_updated_at
  on public.calendar_events (user_id, updated_at desc);

create table if not exists public.reminder_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_type text not null check (resource_type in ('assignment', 'assessment', 'calendar_event')),
  resource_id uuid not null,
  enabled boolean not null default true,
  delivery_mode text not null default 'external_agent' check (delivery_mode in ('external_agent', 'in_app', 'both')),
  lead_minutes integer[],
  evening_before_time time,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, resource_type, resource_id)
);

create index if not exists idx_reminder_rules_user_resource
  on public.reminder_rules (user_id, resource_type, resource_id);

-- ---------------------------------------------------------------------------
-- 3. Integration credentials, OAuth 2.1 PKCE, idempotency, rate limits,
--    incremental change log, activity log, and webhooks
-- ---------------------------------------------------------------------------

create table if not exists public.integration_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  credential_type text not null check (credential_type in ('pat', 'oauth')),
  oauth_client_id text,
  token_prefix text not null,
  token_hash text not null unique,
  scopes text[] not null,
  preset text not null default 'custom',
  resource_audience text,
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  last_used_ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_integration_credentials_user_created
  on public.integration_credentials (user_id, created_at desc);

create index if not exists idx_integration_credentials_token_hash
  on public.integration_credentials (token_hash);

create table if not exists public.oauth_clients (
  client_id text primary key,
  client_name text not null,
  client_uri text,
  redirect_uris text[] not null,
  grant_types text[] not null default array['authorization_code', 'refresh_token'],
  response_types text[] not null default array['code'],
  token_endpoint_auth_method text not null default 'none',
  client_secret_hash text,
  scope text,
  is_dynamic boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_authorization_codes (
  code_hash text primary key,
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  scopes text[] not null,
  code_challenge text not null,
  code_challenge_method text not null default 'S256',
  resource text,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_oauth_authorization_codes_expires
  on public.oauth_authorization_codes (expires_at);

create table if not exists public.oauth_refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  credential_id uuid not null references public.integration_credentials(id) on delete cascade,
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scopes text[] not null,
  resource text,
  expires_at timestamptz not null,
  rotated_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_oauth_refresh_tokens_credential
  on public.oauth_refresh_tokens (credential_id);

create table if not exists public.integration_idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id uuid references public.integration_credentials(id) on delete set null,
  idempotency_key text not null,
  method text not null,
  path text not null,
  request_hash text not null,
  status_code integer not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  unique (user_id, method, path, idempotency_key)
);

create index if not exists idx_integration_idempotency_expires
  on public.integration_idempotency_keys (expires_at);

create table if not exists public.integration_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (bucket, window_start)
);

create table if not exists public.integration_change_log (
  seq bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_type text not null check (resource_type in ('class', 'assignment', 'assessment', 'calendar_event', 'preferences', 'reminder')),
  resource_id uuid not null,
  operation text not null check (operation in ('created', 'updated', 'completed', 'reopened', 'deleted')),
  resource_version bigint not null default 1,
  actor_type text not null default 'user' check (actor_type in ('user', 'integration', 'system')),
  credential_id uuid references public.integration_credentials(id) on delete set null,
  changed_fields text[] not null default '{}',
  summary jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists idx_integration_change_log_user_seq
  on public.integration_change_log (user_id, seq);

create index if not exists idx_integration_change_log_user_occurred
  on public.integration_change_log (user_id, occurred_at desc);

create table if not exists public.integration_activity_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id uuid references public.integration_credentials(id) on delete set null,
  integration_name text not null,
  channel text not null default 'rest' check (channel in ('rest', 'mcp', 'oauth', 'ui')),
  operation text not null,
  resource_type text not null,
  resource_id uuid,
  resource_title text,
  summary text not null,
  reversible boolean not null default false,
  undo_payload jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_integration_activity_log_user_created
  on public.integration_activity_log (user_id, created_at desc);

create table if not exists public.integration_webhooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id uuid references public.integration_credentials(id) on delete set null,
  name text not null,
  url text not null,
  events text[] not null,
  encrypted_secret text not null,
  secret_prefix text not null,
  enabled boolean not null default true,
  failure_count integer not null default 0,
  last_triggered_at timestamptz,
  last_status_code integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_integration_webhooks_user_enabled
  on public.integration_webhooks (user_id, enabled);

create table if not exists public.integration_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.integration_webhooks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null,
  event_type text not null,
  attempt integer not null default 1,
  status text not null check (status in ('delivered', 'failed', 'skipped')),
  response_status integer,
  duration_ms integer,
  error_message text,
  delivered_at timestamptz not null default now()
);

create index if not exists idx_integration_webhook_deliveries_webhook_delivered
  on public.integration_webhook_deliveries (webhook_id, delivered_at desc);

-- ---------------------------------------------------------------------------
-- 4. Triggers for optimistic concurrency versioning & incremental change log
-- ---------------------------------------------------------------------------

create or replace function public.integration_bump_version()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor text := nullif(current_setting('app.integration_actor', true), '');
begin
  new.version := coalesce(old.version, 1) + 1;
  new.updated_at := now();
  if tg_table_name in ('homework', 'tests') and auth.uid() is not null and coalesce(v_actor, 'user') <> 'integration' then
    new.user_modified_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_classes_bump_version on public.classes;
create trigger trg_classes_bump_version
  before update on public.classes
  for each row execute function public.integration_bump_version();

drop trigger if exists trg_homework_bump_version on public.homework;
create trigger trg_homework_bump_version
  before update on public.homework
  for each row execute function public.integration_bump_version();

drop trigger if exists trg_tests_bump_version on public.tests;
create trigger trg_tests_bump_version
  before update on public.tests
  for each row execute function public.integration_bump_version();

drop trigger if exists trg_calendar_events_bump_version on public.calendar_events;
create trigger trg_calendar_events_bump_version
  before update on public.calendar_events
  for each row execute function public.integration_bump_version();

create or replace function public.integration_record_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_resource_type text;
  v_resource_id uuid;
  v_operation text;
  v_version bigint;
  v_actor text := case
    when auth.uid() is not null then coalesce(nullif(current_setting('app.integration_actor', true), ''), 'user')
    else coalesce(nullif(current_setting('app.integration_actor', true), ''), 'integration')
  end;
  v_cred_raw text := nullif(current_setting('app.integration_credential_id', true), '');
  v_cred_id uuid := null;
  v_summary jsonb := '{}'::jsonb;
begin
  if v_actor not in ('user', 'integration', 'system') then
    v_actor := 'user';
  end if;
  if v_cred_raw is not null and v_cred_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_cred_id := v_cred_raw::uuid;
  end if;

  if tg_table_name = 'classes' then
    v_resource_type := 'class';
    v_user_id := coalesce(new.user_id, old.user_id);
    v_resource_id := coalesce(new.id, old.id);
    v_version := coalesce(new.version, old.version, 1);
    v_summary := jsonb_build_object('name', coalesce(new.name, old.name));
  elsif tg_table_name = 'homework' then
    v_resource_type := 'assignment';
    v_user_id := coalesce(new.user_id, old.user_id);
    v_resource_id := coalesce(new.id, old.id);
    v_version := coalesce(new.version, old.version, 1);
    v_summary := jsonb_build_object(
      'title', coalesce(new.title, old.title),
      'class_id', coalesce(new.class_id, old.class_id),
      'completed', coalesce(new.completed, old.completed, false),
      'source_provider', coalesce(new.source_provider, old.source_provider, 'manual')
    );
  elsif tg_table_name = 'tests' then
    v_resource_type := 'assessment';
    v_user_id := coalesce(new.user_id, old.user_id);
    v_resource_id := coalesce(new.id, old.id);
    v_version := coalesce(new.version, old.version, 1);
    v_summary := jsonb_build_object(
      'title', coalesce(new.title, old.title),
      'class_id', coalesce(new.class_id, old.class_id),
      'test_date', coalesce(new.test_date, old.test_date),
      'test_type', coalesce(new.test_type, old.test_type)
    );
  elsif tg_table_name = 'calendar_events' then
    v_resource_type := 'calendar_event';
    v_user_id := coalesce(new.user_id, old.user_id);
    v_resource_id := coalesce(new.id, old.id);
    v_version := coalesce(new.version, old.version, 1);
    v_summary := jsonb_build_object(
      'title', coalesce(new.title, old.title),
      'start_date', coalesce(new.start_date, old.start_date)
    );
  else
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_operation := 'created';
  elsif tg_op = 'DELETE' then
    v_operation := 'deleted';
  elsif tg_table_name = 'homework' and coalesce(old.completed, false) = false and coalesce(new.completed, false) = true then
    v_operation := 'completed';
  elsif tg_table_name = 'homework' and coalesce(old.completed, false) = true and coalesce(new.completed, false) = false then
    v_operation := 'reopened';
  else
    v_operation := 'updated';
  end if;

  insert into public.integration_change_log (
    user_id,
    resource_type,
    resource_id,
    operation,
    resource_version,
    actor_type,
    credential_id,
    summary,
    occurred_at
  ) values (
    v_user_id,
    v_resource_type,
    v_resource_id,
    v_operation,
    v_version,
    v_actor,
    v_cred_id,
    v_summary,
    now()
  );

  return null;
end;
$$;

drop trigger if exists trg_classes_record_change on public.classes;
create trigger trg_classes_record_change
  after insert or update or delete on public.classes
  for each row execute function public.integration_record_change();

drop trigger if exists trg_homework_record_change on public.homework;
create trigger trg_homework_record_change
  after insert or update or delete on public.homework
  for each row execute function public.integration_record_change();

drop trigger if exists trg_tests_record_change on public.tests;
create trigger trg_tests_record_change
  after insert or update or delete on public.tests
  for each row execute function public.integration_record_change();

drop trigger if exists trg_calendar_events_record_change on public.calendar_events;
create trigger trg_calendar_events_record_change
  after insert or update or delete on public.calendar_events
  for each row execute function public.integration_record_change();

-- ---------------------------------------------------------------------------
-- 5. Atomic rate-limit RPC for external integration traffic
-- ---------------------------------------------------------------------------

create or replace function public.consume_integration_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := now();
  v_epoch bigint := floor(extract(epoch from v_now))::bigint;
  v_window_epoch bigint := (v_epoch / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1);
  v_window_start timestamptz := to_timestamp(v_window_epoch);
  v_reset_epoch bigint := v_window_epoch + greatest(p_window_seconds, 1);
  v_count integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid rate limit configuration';
  end if;

  insert into public.integration_rate_limits as rl (bucket, window_start, request_count)
  values (p_bucket, v_window_start, 1)
  on conflict (bucket, window_start)
  do update
    set request_count = rl.request_count + 1
    where rl.request_count < p_limit
  returning request_count into v_count;

  -- Opportunistic bounded cleanup of expired windows for this bucket
  delete from public.integration_rate_limits
  where bucket = p_bucket
    and window_start < v_now - interval '1 hour';

  if v_count is null then
    return jsonb_build_object(
      'allowed', false,
      'limit', p_limit,
      'remaining', 0,
      'reset_at_unix', v_reset_epoch,
      'retry_after_seconds', greatest(1, (v_reset_epoch - v_epoch)::integer)
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'limit', p_limit,
    'remaining', greatest(0, p_limit - v_count),
    'reset_at_unix', v_reset_epoch,
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.consume_integration_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_integration_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Row-level security & least-privilege table grants
-- ---------------------------------------------------------------------------

-- User-facing tables: owner RLS + launch eligibility restrictive policy
alter table public.user_preferences enable row level security;
drop policy if exists user_preferences_owner on public.user_preferences;
create policy user_preferences_owner on public.user_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
drop policy if exists launch_eligibility_required on public.user_preferences;
create policy launch_eligibility_required on public.user_preferences
  as restrictive for all to authenticated
  using (public.is_launch_eligible(auth.uid()))
  with check (public.is_launch_eligible(auth.uid()));

alter table public.calendar_events enable row level security;
drop policy if exists calendar_events_owner on public.calendar_events;
create policy calendar_events_owner on public.calendar_events
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
drop policy if exists launch_eligibility_required on public.calendar_events;
create policy launch_eligibility_required on public.calendar_events
  as restrictive for all to authenticated
  using (public.is_launch_eligible(auth.uid()))
  with check (public.is_launch_eligible(auth.uid()));

alter table public.reminder_rules enable row level security;
drop policy if exists reminder_rules_owner on public.reminder_rules;
create policy reminder_rules_owner on public.reminder_rules
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
drop policy if exists launch_eligibility_required on public.reminder_rules;
create policy launch_eligibility_required on public.reminder_rules
  as restrictive for all to authenticated
  using (public.is_launch_eligible(auth.uid()))
  with check (public.is_launch_eligible(auth.uid()));

-- Secret/token/audit/webhook tables: strictly service_role only (no direct anon/authenticated access)
alter table public.integration_credentials enable row level security;
alter table public.oauth_clients enable row level security;
alter table public.oauth_authorization_codes enable row level security;
alter table public.oauth_refresh_tokens enable row level security;
alter table public.integration_idempotency_keys enable row level security;
alter table public.integration_rate_limits enable row level security;
alter table public.integration_change_log enable row level security;
alter table public.integration_activity_log enable row level security;
alter table public.integration_webhooks enable row level security;
alter table public.integration_webhook_deliveries enable row level security;

revoke all on
  public.integration_credentials,
  public.oauth_clients,
  public.oauth_authorization_codes,
  public.oauth_refresh_tokens,
  public.integration_idempotency_keys,
  public.integration_rate_limits,
  public.integration_change_log,
  public.integration_activity_log,
  public.integration_webhooks,
  public.integration_webhook_deliveries
from anon, authenticated;

grant select, insert, update, delete on
  public.integration_credentials,
  public.oauth_clients,
  public.oauth_authorization_codes,
  public.oauth_refresh_tokens,
  public.integration_idempotency_keys,
  public.integration_rate_limits,
  public.integration_change_log,
  public.integration_activity_log,
  public.integration_webhooks,
  public.integration_webhook_deliveries
to service_role;

notify pgrst, 'reload schema';
commit;
