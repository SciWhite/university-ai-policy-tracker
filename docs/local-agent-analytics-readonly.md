# Local Agent Read-Only Analytics Access

This document records the compliant, read-only data channels available to local agents on the operator machine for inspecting `eduaipolicy.org` traffic, search, crawler, and analytics data without manual browser login and without weakening any production security boundary.

## 1. Available Compliant Read-Only Channels (No Production Changes Needed)

| Channel | Data covered | Credential location (gitignored, main checkout) | Command / Entry |
|---|---|---|---|
| Private Analytics Dashboard API (`GET /api/internal/analytics/dashboard`) | Onsite Supabase events (7–180d, visitors, sessions, bounce rate, direct/search/AI/referral mix, countries, landing pages, funnel, recent event samples), bot families, suspected-automation signals, search API telemetry, plus GSC & Bing summaries | `.local/secrets/analytics-20261214` (Basic Auth user `uapt`, >=32 chars; `proxy.ts` fails closed with 404 if unset/short) | `node scripts/analytics-query.mjs` |
| Google Search Console API | Search queries, pages, countries, devices, impressions, clicks, CTR, position (`webmasters.readonly` scope) | `.env.agents.local` + `.local/secrets/gsc-eduaipolicy-service-account.json` | `node scripts/gsc-query.mjs` |
| Bing Webmaster & Clarity Export APIs | Bing crawl/query/page stats; Clarity 72h rolling live insights (10 calls/day limit) | `.env.agents.local` (`BING_WEBMASTER_API_KEY`, `CLARITY_API_TOKEN`) | Via dashboard API or bounded read-only scripts |

### Using `scripts/analytics-query.mjs`

```bash
# Last 7 days summary (default, America/Toronto calendar day boundary)
node scripts/analytics-query.mjs --days 7 --no-compare

# Inspect Direct traffic composition over the last 30 days
node scripts/analytics-query.mjs --days 30 --section direct --no-compare

# Filter by source, country, device, or locale
node scripts/analytics-query.mjs --from 2026-12-25 --to 2026-12-31 --source direct --country CN --section direct --no-compare

# Inspect known bots and suspected-automation diagnostics
node scripts/analytics-query.mjs --days 30 --section bots --no-compare

# Inspect Bing / GSC / Clarity sections
node scripts/analytics-query.mjs --days 30 --section bing --no-compare
```

The script works from both the main checkout and linked git worktrees (it locates the main checkout via `.git` when run inside a worktree). It only sends `GET` requests and never prints passwords, `Authorization` headers, or raw secret file contents.

## 2. Security Boundaries (Non-Negotiable)

- **Do not copy `SUPABASE_ANALYTICS_SECRET` to local agent environments.** In `packages/db/supabase/20260711_analytics_dashboard_source_rollup.sql`, the same `mirror_secret` authenticates both read RPCs (`uapt_list_analytics_events_window`, `uapt_private_analytics_rollup`) and the write RPC (`uapt_record_analytics_event`). Copying it locally would grant write access to `public.analytics_events`.
- **Keep `public.analytics_events` RLS lockdown intact.** `packages/db/supabase/20260711_analytics_events_rls_lockdown.sql` revokes direct table access from `anon` and `authenticated`; do not relax RLS or grant table access to `anon`.
- **Never weaken `apps/web/proxy.ts` Basic Auth or lockout controls**, and never print or commit `.local/secrets/*` or `.env.agents.local`.

## 3. Optional Stop-Point Proposal: Row-Level Read-Only Supabase SQL Access

The dashboard API (`scripts/analytics-query.mjs`) already covers aggregated reporting, source/country/landing-page filters, bot/automation signals, and the 20–30 most recent event rows.

Only if full row-level SQL queries against `public.analytics_events` are later required (for example, clustering thousands of `direct` `visitor_id` / `payload` rows beyond the dashboard's aggregation), the minimal compliant production change (requires explicit owner approval before execution) is:

1. Create a dedicated read-only PostgreSQL role `uapt_agent_ro` in production Supabase with `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, and `ALTER ROLE uapt_agent_ro SET statement_timeout = '10s'` + `SET default_transaction_read_only = on`.
2. Grant `USAGE ON SCHEMA public` and `SELECT` **only** on `public.analytics_events` (or a sanitized read-only view `public.analytics_events_ro` if any column should be excluded). Explicitly keep `private.*` schema and all `SECURITY DEFINER` write/retention functions ungranted.
3. Store the read-only connection string only in the main checkout's gitignored `.local/secrets/supabase-analytics-ro.env` (`chmod 600`) — never in Git, never in global host MCP configs unless separately approved by the owner.
4. Keep production `hermes-agent-prod` app credentials and `INTERNAL_ANALYTICS_PASSWORD` completely separate from `uapt_agent_ro`.
