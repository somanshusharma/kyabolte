# Admin Analytics & Business Insights Studio: migration plan

## What exists today (inspected 15 Dec 2026)

| Table | Purpose | Reused for |
| --- | --- | --- |
| `polls`, `poll_options`, `categories` | Organic polls | Live poll analytics, trending, poll manager |
| `votes` | One row per vote, written only by `cast_vote()` | Source of truth for every vote count and interval |
| `poll_views` | Deduplicated views (30 min per visitor) | View-to-vote conversion, trending engagement |
| `poll_shares` | Share taps by channel | Engagement, trending |
| `profiles` | Role (`user` / `admin`), guest flag | Admin checks, registered vs guest |
| `app_settings` | Voting limits, background | Unchanged |

The public app has **no** POV submissions, predictions, audio, likes or saves today. Their event types are accepted by the
tracker so they count from the day those features ship; until then their admin screens show "no data yet", never sample numbers.

## New migrations

### `20261215000001_analytics.sql` (Phases 1 to 3)

| Object | Kind | Notes |
| --- | --- | --- |
| `user_sessions` | table | One row per browser session. Anonymous device id (random, stored on the device), optional `user_id`. `last_seen_at` is updated by events and a 60 s heartbeat, which gives "active now" and session duration. |
| `user_events` | table | Raw events, 11 allowed types, optional `poll_id`, small `props` json. Indexed by time, type and poll. |
| `visitor_days` | table | One row per device per Indian calendar day. Makes DAU/WAU/MAU and retention cheap (no raw event scans). |
| `poll_analytics` | table | Per poll, per option, per minute vote counter, kept exact by a trigger on `votes` (insert and delete). All 1/5/15/60 minute interval charts read this, never the raw votes. |
| `daily_analytics` | table | Per-day rollup (DAU, sessions, votes, views, shares, POVs, durations). Refreshed by `pg_cron` every 10 minutes for today and yesterday. |
| `track_events()` | function | The only way events are written. Validates type, batch size, props size, rate per session; `vote_submitted` is accepted only if the caller really has a vote on that poll. |
| `admin_platform_overview(from, to)` | function | Overview cards. |
| `admin_live_poll(poll, interval, window)` | function | Per-option cumulative and interval series. |
| `admin_live_polls()` | function | All live polls with votes, last 15 min, last hour, velocity. |
| `admin_behaviour(from, to)` | function | Funnel, conversions, session stats, audio, retention cohorts. |
| `admin_trending(mode, category)` | function | Scored ranking; formula documented in the function and in the UI. |
| `admin_vote_alerts()` | function | Unusual voting patterns, phrased as "review", never "fraud". |
| Realtime | publication | `votes` added to `supabase_realtime`; RLS means only admins (and each voter's own rows) are delivered. |

### `20261215000002_research.sql` (Phases 4 and 5)

| Object | Kind | Notes |
| --- | --- | --- |
| `business_clients` | table | Company, industry, contact. Admin only. |
| `client_access` | table | Which signed-in account may see which client's projects. |
| `research_projects` | table | Objective, audience, geography, dates, target, status (`draft`, `active`, `paused`, `completed`, `report_generated`). |
| `research_surveys` | table | Public link slug and sponsor label for a project. |
| `research_questions` | table | `yes_no`, `single_choice`, `multi_choice`, `rating`, `preference` (ranking); one may be marked as the breakdown segment (for example region). |
| `research_responses` / `research_answers` | tables | One submission per respondent per survey; one answer row per chosen option or rating. Never mixed with organic `votes`. |
| `research_reports` | table | Frozen snapshot of computed numbers, admin-written findings, optional AI summary (marked as interpretation), share token. |
| `submit_research_response()` | function | Server-side validation of every answer, dates, status, rate limits. |
| `project_results()` | private function | One aggregation used by admin screens, client portal and reports. |
| Client functions | functions | `client_projects()`, `client_project_results()`, all checked against `client_access`. |
| `get_shared_report(token)` | function | Public read of one report by an unguessable, revocable, expiring token. |

## Security

* Every new table has RLS. Raw events, sessions, rollups and research data are admin-only; clients read only through
  functions that check `client_access`; the public can only submit through validated functions.
* No service-role key in the app. The optional AI summary runs in an Edge Function using the caller's own session.
* Organic polls and votes are untouched: research responses live in their own tables, sponsored surveys are always labelled.
