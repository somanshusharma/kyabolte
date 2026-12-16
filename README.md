# KyaBolte: See Where You Stand.

Your opinion. Everyone else's. Discover the difference.

An India-first opinion platform: one question per screen, one tap to vote, instant results, and a share card that brings friends to the same question. It includes a phone-friendly admin panel at `/admin` for publishing a poll in under a minute.

## How it is built

```
client/     React 18 + TypeScript + Tailwind CSS (Vite). The whole site and the admin panel.
supabase/   SQL migrations (schema, security rules, functions), seed content, database tests.
```

There is no separate backend server. The browser talks to Supabase directly:

| Need | Supabase feature |
| --- | --- |
| Data | Postgres, with Row Level Security on every table |
| Voting, feeds, admin actions | Postgres functions called over the API |
| Sign-in, guest voting | Supabase Auth (email and password, anonymous sessions) |
| Poll photos | Supabase Storage (`poll-images` bucket) |
| Scheduled publishing | `pg_cron`, running inside the database every minute |

No Edge Functions are needed: voting and admin rules run inside the database, next to the data, so there is no service-role key anywhere in this project.

## Setup

You need Node.js 20+ and a Supabase project.

### 1. Create the database

In the Supabase dashboard, open **SQL Editor** and run these files in order, pasting each one and pressing Run:

1. `supabase/migrations/20261214000001_schema.sql` (tables, security rules, functions)
2. `supabase/migrations/20261214000002_storage.sql` (photo bucket)
3. `supabase/migrations/20261214000003_scheduler.sql` (scheduled publishing)
4. `supabase/migrations/20261214000004_site_background.sql` (site background setting)
5. `supabase/migrations/20261215000001_analytics.sql` (anonymous behaviour tracking, vote counters and admin analytics)
6. `supabase/migrations/20261215000002_research.sql` (Business Insights Studio: clients, sponsored surveys, reports)
7. `supabase/migrations/20261215000003_analytics_jobs.sql` (scheduled rollups, event clean-up, closing ended projects)
8. `supabase/seed.sql` (8 categories and 40 opening questions, all with zero votes)

If the scheduler file says the `pg_cron` extension is unavailable, enable it under **Database > Extensions** and run the file again.

With the Supabase CLI you can instead run `supabase link` and `supabase db push`, then paste `seed.sql` into the SQL editor.

### 2. Switch on guest voting

Under **Authentication > Sign In / Providers**, enable **Anonymous sign-ins**. Without it, only signed-in people can vote and guests see "voting isn't available".

For a quick start, also turn off **Confirm email** for the Email provider so new accounts work immediately. Turn it back on once you have set up an email sender.

### 3. Connect the app

```bash
npm install
copy client\.env.example client\.env     # macOS/Linux: cp client/.env.example client/.env
```

Fill in `client/.env` from **Project Settings > API**:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

Then run it:

```bash
npm run dev          # http://localhost:5173
```

The KyaBolte project's URL and publishable key are also built in as defaults (`client/src/lib/supabase.ts`), so the app runs without a `.env` file. Values in `client/.env` take priority, which is how you point it at a different project.

### 4. Make yourself an admin

1. Open `/profile` on the site and create an account with your email.
2. In the SQL editor, run (with your email):

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

3. Open `/admin`.

Admin access exists only as this value in the database. Nothing in the browser can grant it.

## Admin panel (`/admin`)

Built for a phone first; it also works on tablets and desktops. Sections:

- **Overview**: active now (last 5 minutes), daily, weekly and monthly active visitors, votes, sessions, average session length, votes per session, live polls and POV submissions, with a change against the previous period. Filter by Today, Yesterday, 7 days, 30 days or a custom range, in Indian time.
- **Live Analytics**: every open poll with votes in the last 1, 5 and 15 minutes and hour. Open one for current percentages, votes per interval (1, 5, 15 or 60 minutes), and two separate percentage charts: the cumulative share (how the public result moved) and the share within each interval (who is voting now). Updates live through Supabase Realtime.
- **Poll Manager**: the original Create, Manage, Results, Categories and engagement screens.
- **Trending**: polls ranked by recent votes, distinct networks, engagement and growth (Now, 15 min, 1 hour, Today, Fastest growing, By category). The formula is shown on the screen. **Activity alerts** point out unusual pace, many votes from one network, or a sudden swing, in neutral words; they never judge an opinion.
- **Audience Analytics**: the session funnel (view, vote, results, share, POV), session lengths, new and returning visitors, devices, how sessions started, weekly retention and per-poll conversion.
- **POV Insights** and **Predictions & Leaderboard**: ready for `pov_submitted` and `prediction_submitted` events. The public site has neither feature yet, so these screens say so instead of showing numbers.
- **Business Insights Studio**, **Clients & Research Projects** and **Reports**: see below.
- **Create Poll**: question, 2 to 4 options, category, optional photo from the gallery or camera, then **Publish Now**, **Schedule** or **Save Draft**. After publishing you get the link with Copy link and Share on WhatsApp.
- **Manage Polls**: cards with status, votes and dates. Edit, duplicate, publish or unpublish, archive, delete (with confirmation), view results.
- **Results** for each poll: votes and percentage per option, votes per day for 14 days, share taps by channel, views.
- **Settings**.
- **Site background** (in Settings): upload any photo to show behind the home page and question feed, and choose how strongly it shows. It sits under a wash of the page colour so text stays readable.

**Use it like an app.** Open `/admin` on your phone and choose "Add to Home Screen" (Safari: Share menu; Chrome: browser menu). It installs as "KyaBolte Admin" and opens full screen.

**Photos** are resized in the browser to a 1600px JPEG before upload, so a large camera photo uploads quickly on mobile data.

**Editing after votes.** Once a poll has votes, its question and options are locked, in the form and in the database, because rewording would change what people voted for. Category, photo, dates and labels stay editable. To change the wording, duplicate it as a new poll, or use **Reset votes**, which deletes that poll's votes after an explicit confirmation.

**Scheduling.** A scheduled poll is hidden from the public until its time. A database job publishes it; your phone does not need to stay on. Even if that job is late, the poll becomes visible on time, because the read rules treat "scheduled and due" as published.

## Analytics: what is tracked

The site records anonymous behaviour events (`poll_viewed`, `poll_swiped`, `vote_submitted`, `results_viewed`, `poll_shared`, and, once those features exist, likes, saves, POVs, predictions and audio plays). Each browser gets a random id; a session ends after 30 minutes without activity. No name, email or phone number is collected to browse or vote.

Events go through the `track_events` database function, which checks every event: known types only, real polls only, `vote_submitted` only when the vote is really stored, and caps per session. Vote counts never come from events: they come from stored votes, through per-minute counters kept by a database trigger. Daily figures are rolled up every 10 minutes by a scheduled job, and raw events older than 13 months are deleted.

Behaviour tracking started on 15 December 2026, so earlier days show votes only.

## Business Insights Studio (sponsored research)

1. **Clients & Research Projects**: add a client, then a project with its objective, audience, geography, dates and response target.
2. **Survey builder**: yes/no, multiple choice (one or several answers), rating (1 to 5 or 1 to 10) and preference-ranking questions, up to 20 per survey. One choice question can be marked for breakdowns (for example region); groups under 30 responses are never shown. Questions lock once responses arrive.
3. **Launch** the project and share the survey link (`/r/<slug>`). Every survey shows its sponsor label, for example "Sponsored research by Acme Foods". Each account answers once, and every answer is validated in the database.
4. Results update live. When the end date passes, a scheduled job marks the project completed.
5. **Generate report**: freezes the numbers and builds a 14-section report, from executive summary to conclusion. Sections are labelled as observed data, analyst writing or AI interpretation. Export it as PDF (the browser's Save as PDF) or CSV, or create an expiring share link (`/reports/<token>`) that you can revoke.
6. **Client portal** (`/client`): on a client's page, give an existing account read-only access by email. That person sees only their company's launched projects, live progress, results and reports.

Research answers live in their own tables. They never touch public polls, so a client cannot change organic results.

**AI summary (optional).** The `research-summary` Edge Function asks Claude for a short interpretation of a report's frozen numbers, with instructions not to add figures, causes or demographics. It runs with the admin's own sign-in, never the service-role key. To turn it on, add an `ANTHROPIC_API_KEY` secret to that function in Supabase (**Edge Functions > research-summary > Secrets**). Without it, the button explains that it is not set up. Deploy it with `supabase functions deploy research-summary` if you use another project.

## Public features

All of these run through database functions that check every rule on the server; the browser cannot change counts, points or rankings.

- **Feed** (`/`): one question per screen with snap scrolling. Each card can carry a 15–20 s audio story (never autoplays; pauses when off screen; one at a time; captions), a muted background video, context text, likes, saves, sharing and a **Why** button.
- **Voting**: one vote per person per question, enforced by the database. Votes are final unless the poll allows changing your answer (changing removes your written reason).
- **POVs (reasons)**: after voting, people can say why (10–500 characters, no links or contact details). A reason stays private unless its writer ticks "Show my reason to other voters"; then voters see it at once, and anyone can once voting closes, always without a name. Everyone who has voted may also see an AI summary, labelled as AI-generated, made by the `pov-summary` Edge Function once a poll has at least `min_povs_for_summary` (default 20) visible reasons. Admins can hide reasons and re-run the summary under POV Insights.
- **Explore** (`/explore`): Trending, Most voted, Newest, Most discussed, topics, and search across questions, topics and predictions.
- **Predictions** (`/predict`) and **Leaderboard** (`/leaderboard`): free predictions that lock at a deadline; an admin records the verified result with a note and source, and correct calls earn points. No money, stakes or fees. The leaderboard (week, month, all time) lists accounts with at least `leaderboard_min_resolved` (default 3) resolved predictions.
- **Weekly challenge** (`/challenge`): exactly 20 questions, free, one submission. Prizes show only when an admin marks them confirmed. Admins announce winners after closing (Admin → Challenge & Notifications).
- **Saved** (`/saved`), **Notifications** (`/notifications`, in-app; browser permission is asked only from a button), **Profile** (display name, points, badges, data download, delete), **Terms** and **Privacy** (plain-language drafts: get a legal review before running prizes or sponsored campaigns at scale).

Setup for these: run migrations `20261216000001_public_features.sql` and `20261216000002_audio_storage.sql`, deploy `supabase/functions/pov-summary`, and set the `ANTHROPIC_API_KEY` secret for it.

## Security model

- **Row Level Security on every table.** The browser holds only the public anon key.
- **Public**: can read published polls, their options, active categories. Nothing else.
- **Votes**: no one can insert, change or delete a vote row directly. The only path is the `cast_vote` function, which checks that the poll is live and open, that the option belongs to that poll (also enforced by a foreign key), and that this voter has not voted (also enforced by a unique constraint).
- **Results** are computed from stored vote rows. They are returned only after the visitor has voted or voting has closed, so they cannot be read in advance.
- **Guests** vote through a Supabase anonymous session: a server-issued identity, not a browser flag. Creating an account upgrades that same identity, so their votes stay theirs.
- **Abuse limits** per network address, enforced in the database: votes per minute, and votes per poll per day. Both are adjustable in Settings. Addresses are stored only as salted hashes.
- **Admins**: every admin function checks the caller's role in the database. The role column cannot be updated by its owner.
- **Storage**: anyone can view poll photos; only admins can upload or delete.
- **Analytics tables** are readable only by admins and written only by database functions and triggers.
- **Research**: clients and the public have no direct table access. Clients read their own projects only through functions that check their access; share links are random 64-character tokens that expire.

What this does not do: it is not verified one-person-one-vote. Someone who clears their browser data gets a new guest identity. For stronger protection, enable CAPTCHA for anonymous sign-ins in Supabase Auth (Turnstile or hCaptcha), or require phone sign-in.

## Deploying

The app is a static site. Any static host works (Vercel, Netlify, Cloudflare Pages).

- Build command: `npm run build`
- Output folder: `client/dist`
- Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- Page refreshes on routes like `/admin` need the host to serve `index.html` for unknown paths. `client/vercel.json` and `client/public/_redirects` already do this for Vercel and for Netlify or Cloudflare Pages.

In Supabase, set **Authentication > URL Configuration > Site URL** to your domain.

Before a public launch, check **Authentication > Rate Limits**. Supabase limits anonymous sign-ins per network address per hour, and many Indian mobile users share one address, so raise that limit to suit your traffic.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Run the site locally |
| `npm run build` | Typecheck and build to `client/dist` |
| `npm test` | Database, analytics, research and results-logic tests |
| `npm run typecheck` | TypeScript check |

`npm test` runs the real migration and seed files against an in-memory Postgres with Supabase's auth pieces stubbed. It checks the security rules, voting, scheduling and admin functions. It does not exercise Supabase Storage, `pg_cron` or the hosted Auth service.

## Test content

`supabase/test-content` holds 60 polls and 23 predictions, each made to test a different layout or interaction. Every item has `is_test = true`, shows a "Test" label on the site and starts with no votes. Pictures, clips and voice files are in `client/public/test-media` and are served by the site itself, so deploy the site before you show the content on another address.

- **Manage it:** Admin > Poll Manager > Test content. There you can hide it all with one switch, reorder, edit, delete, clear test votes, or delete everything. Real content is never touched.
- **Simulated results** are made-up numbers for checking the design. They are stored apart from votes, always labelled, and shown only after a tap on "Show simulated result".
- **Change it:** edit `content.mjs`, run `node supabase/test-content/build.mjs`, then run `test-content.sql` in the SQL editor. Running it again restores the original set and removes the votes on it.
- **Before launch:** switch off "Show test content on the site", or delete it.

### Run everything locally

`npm run dev:api` starts a throwaway backend with this content, and `npm run dev:local` starts the site on http://localhost:5174 against it. Nothing reaches the real project, and everything resets when you stop it. Sign in at `/admin` as `admin@local.test` with any password.

## Demo content (older)

`supabase/demo` holds labelled test content: 30 polls of each type, 30 predictions of each format and one quiz. Every question starts with "DEMO: " and has no votes.

- **Add it:** run `supabase/demo/demo-seed.sql` in the Supabase SQL editor, once.
- **Remove it before launch:** run `supabase/demo/remove-demo.sql`. It deletes only items whose question or title starts with "DEMO: ".
- **Change it:** edit `content.mjs`, then run `node supabase/demo/build-demo.mjs`.
- **Voice clips** are not in Git. On Windows, run `powershell -ExecutionPolicy Bypass -File supabase/demo/make-voice.ps1`. They play only while the site runs at `http://localhost:5173`.

## Brand

- `client/src/brand.ts`: name, wordmark, tagline and copy.
- `client/src/index.css` `@theme`: colours and fonts. The public site is tangerine and teal on cream: `ink` is the page and surface scale, `cocoa` the text colour, `brand` the tangerine. Share-card colours are in `client/src/lib/share.ts`.
- `client/src/components/Shell.tsx` `BrandMark`: the logo.
- `client/public`: favicon, app icons, link-preview image, app manifests.

## Known limits

- **Link previews** on WhatsApp show the KyaBolte card for every link, not the specific question. A static site cannot vary the preview per page. This needs a small function on your host (for example Vercel middleware) and can be added once hosting is chosen.
- **Signing in to an existing account** on a device where you voted as a guest does not merge those guest votes into the account. Creating a new account from a guest session does keep them.
- **"What people think"** is a fixed template built from the vote counts, so it never invents reasons. To use an LLM, generate the text in an Edge Function from the same counts and cache it on the poll.
- **Counts** are computed from vote rows on each request. That is exact and fine at MVP scale; add cached per-option counters when single polls reach hundreds of thousands of votes.
- **Search** is a simple text match on the question.
- **No password reset screen** yet.
