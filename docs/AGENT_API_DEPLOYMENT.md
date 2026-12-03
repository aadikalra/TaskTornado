# TaskTornado Autonomous Agent API — Deployment & Operations Guide

## 1. Environment Variables

Ensure the following environment variables are configured in your deployment environment (Vercel / Netlify / staging):

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side credential lookup, rate-limit RPC, and RLS-verified scoped queries |
| `INTEGRATION_ENCRYPTION_KEY` | Yes (for webhooks) | 64-character hex AES-256-GCM key used to encrypt webhook signing secrets (falls back to `AI_KEY_ENCRYPTION_KEY` if unset) |
| `INTEGRATION_IP_HASH_SALT` | Recommended | Random secret string for privacy-preserving `last_used_ip_hash` audit records |

Generate a 64-hex key with:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 2. Database Migration (Non-Destructive)

Apply `supabase/migrations/20261202000000_add_agent_api_and_integrations.sql` to staging first, verify, and then apply to production:

```bash
# Link or target your staging Supabase project first
npx supabase db push --dry-run
npx supabase db push
```

The migration is additive and wrapped in a transaction:
- Adds optional metadata, sync, timezone, and optimistic-concurrency `version` columns to `public.classes`, `public.homework`, and `public.tests`.
- Backfills `due_date_local` on existing `homework` rows without altering existing `due_date` timestamps.
- Adds `user_preferences`, `calendar_events`, `reminder_rules`, `integration_credentials`, `oauth_clients`, `oauth_authorization_codes`, `oauth_refresh_tokens`, `integration_idempotency_keys`, `integration_rate_limits`, `integration_change_log`, `integration_activity_log`, `integration_webhooks`, and `integration_webhook_deliveries`.
- Enables strict RLS on all new tables (`service_role`-only for credential/token/secret tables; owner + `is_launch_eligible` RLS for user tables).

## 3. Verification Checklist (Staging)

1. `GET /api/v1/capabilities` returns `200` with `api_version: "v1"`.
2. `GET /api/v1/openapi.json` returns valid OpenAPI `3.1.0`.
3. `GET /.well-known/oauth-protected-resource` and `GET /.well-known/oauth-authorization-server` return valid discovery JSON.
4. `GET /api/v1/me` without Authorization returns `401` with `WWW-Authenticate` header.
5. Sign in to `/settings#integrations`, generate a scoped PAT, call `GET /api/v1/overview`, and confirm activity log entry appears.
6. Confirm `POST /api/mcp` responds to `initialize` and `tools/list`.

## 4. Rollback Procedure

Because all schema additions are backward-compatible and non-destructive, rolling back the application deployment leaves existing UI features intact. If you also need to remove the new integration tables/triggers in an emergency:

```sql
begin;
drop trigger if exists trg_classes_bump_version on public.classes;
drop trigger if exists trg_homework_bump_version on public.homework;
drop trigger if exists trg_tests_bump_version on public.tests;
drop trigger if exists trg_calendar_events_bump_version on public.calendar_events;
drop trigger if exists trg_classes_record_change on public.classes;
drop trigger if exists trg_homework_record_change on public.homework;
drop trigger if exists trg_tests_record_change on public.tests;
drop trigger if exists trg_calendar_events_record_change on public.calendar_events;
drop function if exists public.integration_bump_version();
drop function if exists public.integration_record_change();
drop function if exists public.consume_integration_rate_limit(text, integer, integer);
drop table if exists
  public.integration_webhook_deliveries,
  public.integration_webhooks,
  public.integration_activity_log,
  public.integration_change_log,
  public.integration_rate_limits,
  public.integration_idempotency_keys,
  public.oauth_refresh_tokens,
  public.oauth_authorization_codes,
  public.oauth_clients,
  public.integration_credentials,
  public.reminder_rules,
  public.calendar_events,
  public.user_preferences;
notify pgrst, 'reload schema';
commit;
```
