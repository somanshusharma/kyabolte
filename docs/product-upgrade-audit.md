# KyaBolte product upgrade: audit, gap analysis and plan

Date: 15 December 2026. Branch `admin-analytics-studio`, commit `62576e2`. Live Supabase project `sreijumnfhtddwbnfzkz`.

Nothing in this document has been built yet. It describes what exists today, what the new brief asks for, and a proposed order of work for approval.

---

## 0. What exists today (inspected)

**Stack.** React 18 + TypeScript + Vite + Tailwind v4, react-router 6, lucide-react, supabase-js. No other runtime dependencies. No backend server: all business logic is in Postgres functions (`SECURITY DEFINER`, `search_path=''`) called over Supabase RPC, plus two Edge Functions (`pov-summary`, `research-summary`). Hosting config for Vercel (`client/vercel.json`) and Netlify (`client/public/_redirects`). Tests: 38 PGlite database tests + 1 client test file, all passing.

**Live database.** 35 tables, all with RLS on. 15 applied migrations. 40 polls, 99 options, 8 categories, **0 votes, 0 users, 0 admins**. 4 cron jobs (publish scheduled polls, refresh daily analytics, purge old events, complete ended research projects). Storage buckets: `poll-images` (public, 5 MB, JPEG/PNG/WebP) and `poll-audio` (public, 10 MB, audio types). Edge Functions `pov-summary` and `research-summary` are deployed.

**Design system.** Cream page (`ink-900 #fff7ee`), cocoa text (`#1f1410`), tangerine brand (`#ff5a1f`), teal accents. Fonts: Sora (display) and Inter (text). Feed slides are dark and full-bleed with a yellow question box and a right-hand action rail. Inner pages are cream with white rounded panels. One CSS keyframe (`rise`). `prefers-reduced-motion` is respected globally.

**Public routes.** `/` and `/p/:slug` (feed), `/explore`, `/predict`, `/predict/:slug`, `/leaderboard`, `/challenge`, `/challenge/:id`, `/saved`, `/notifications`, `/profile`, `/about`, `/terms`, `/privacy`, `/r/:slug` (sponsored research survey), `/reports/:token`, `/client/*` (client portal).

**Admin routes (`/admin`).** Overview, Live analytics, Poll manager (all polls / create / categories / engagement), Trending, Audience, POV insights + moderation, Predictions & leaderboard + manager, Challenge & notifications, Business Insights Studio, Clients & research projects, Reports, Settings. Mobile bottom bar + "More" sheet.

---

## 1. Already implemented and working

| Area | What works | Where |
|---|---|---|
| Vertical feed | Full-screen snap scrolling, one poll per slide, keyboard and button navigation, no auto-advance, infinite loading, category/sort chips, deep links `/p/:slug` | `pages/FeedPage.tsx`, `components/FeedCard.tsx` |
| Poll media | Optional image, muted looping background video (plays only on the active slide), audio story with captions, play/pause/mute/progress, one-at-a-time, pauses off-screen | `FeedCard.tsx`, `AudioStory.tsx` |
| Voting | One vote per identity (`unique(poll_id,user_id)`), per-IP rate limits, server-side checks in `cast_vote`, optional vote change, results with % and counts after voting | `cast_vote`, `lib/results.ts` |
| Like / save / share | Server-side like and save, native share with copy fallback, share image, shares counted only when completed | `set_like`, `set_saved`, `ShareSheet.tsx`, `lib/share.ts` |
| POV | Private reasons after voting, validation (length, links, contact details), AI summary only above a threshold and labelled, admin hide/show and refresh | `submit_pov`, `PovSheet.tsx`, `pov-summary` |
| Predictions | Choice-based predictions (2–6 options), deadline lock on the server, admin-only verified resolution with note and source, points awarded on the server, crowd split hidden until you predict, void/cancel | `predictions` tables, `PredictPages.tsx`, `PlayAdmin.tsx` |
| Leaderboard | Week / month / all-time, accounts only, minimum resolved predictions | `get_leaderboard` |
| Weekly challenge | Exactly 20 questions enforced at publish, one submission, prize shown only when confirmed, rankings, winners, answers revealed | `challenges` tables, `ChallengePages.tsx` |
| Profile | Display name, points, correct calls, badges (computed), challenge history, saved link, data download, account deletion | `ProfilePage.tsx` |
| Notifications | In-app centre and bell, unread count, broadcast from admin, permission asked only from a button | `notifications`, `NotificationBell.tsx` |
| Explore | Trending, most voted, newest, most discussed, topics, search across polls, topics, predictions | `ExplorePage.tsx`, `search_site` |
| Analytics | Sessions, events (views, votes, shares, saves, audio, POV, predictions, challenge), daily rollups, admin dashboards | `track_events`, `lib/analytics.ts`, admin pages |
| Sponsored | Sponsored label and disclosure on polls; sponsored research surveys and client reports | `research` tables |
| Security | RLS on every table, direct table access revoked where functions are used, admin checks inside every admin function, service role only in Edge Functions | migrations |

## 2. Partially implemented

| Requirement | What exists | What is missing |
|---|---|---|
| Flexible content builder | Fixed fields: image, video URL, audio, captions, context | Ordered, toggleable content blocks; detailed explanation / Read more; extra images; source links; info blocks; reordering; per-slide layout choice; live preview |
| Poll formats | Text options (2+) | Explicit YES/NO style, image options, per-format presentation |
| Prediction formats | Choice options only (covers winner, YES/NO, multiple choice, score *ranges*, custom) | Exact number, numeric range input, exact score, date, ranking, percentage, poll-percentage; scoring rules for each |
| Predictions in the feed | Separate `/predict` pages | Predictions as slides in the main feed |
| Media upload | Images (compressed) and audio uploaded to Storage | Video upload (video is an external URL only); media library; replacing media keeps old files forever |
| Result reveal / recap | Detail page shows your pick, the verified answer, points | Animated reveal, confidence, community comparison, personal accuracy, previous performance |
| Badges | Computed on the fly (`private.user_badges`) | Stored unlocks (needed for "badge unlocked" moment), achievements catalogue |
| Leaderboard fairness | Points, with a minimum resolved count | Accuracy-aware ranking; category leaderboards |
| Profile | Name, points, badges, challenge history | Avatar, accuracy %, category expertise, prediction history list, streaks, battle history |
| Admin on mobile | Poll form is mobile-first | Prediction and challenge editors are usable but long; no preview; no media library |
| Analytics | Most events | `prediction_viewed`, `confidence_selected`, `result_viewed`, accuracy and category engagement reports |
| Auditable resolution | Note, source, time stored | **Who** resolved is not stored; no admin audit log |

## 3. Missing

- Confidence meter and confidence-aware scoring.
- Streaks (weekly participation).
- Head-to-head battles.
- "Predict the percentage" linked to a poll, with automatic resolution from real vote data.
- Weekly prediction league (a configurable set of predictions per week, own leaderboard, optional gift).
- Category expertise (per-category accuracy and badges).
- Missions (themed goals with non-cash points and badges).
- "Explain your prediction" (private reasoning, optional publish).
- Optional **public** POVs (user chooses to publish). See conflict note in section 8.
- Admin: Media Library, User Management, Leaderboards admin view, slide preview (mobile/desktop), "Prediction" as a content type in the same creation flow as polls.
- Avatar upload.
- Real performance measurement (LCP/INP/CLS) on a mid-range Android profile.

## 4. Needs improvement

1. **Visual design.** The feed is already immersive, but every slide uses the same layout (dark backdrop, yellow box, pill options). The brief asks for each slide to look designed for its content. Proposed: a small set of **slide layouts** chosen automatically from the configured content (and overridable by the admin), all sharing one identity: photo-led, video-led, audio/editorial, text poster, and prediction "match-up". Inner pages lean on many rounded white cards, which the brief calls out; they should move to a flatter, more editorial look.
2. **Feed rendering.** Every loaded slide stays mounted. Images are lazy and video only plays when active, but after 40+ slides the DOM and memory grow. Render only the active slide ±2 (with fixed-height placeholders so scroll snap is unchanged).
3. **Prediction scoring** is a flat "points if correct". Needs per-format scoring and an optional, transparent confidence formula.
4. **Admin forms** are separate per content type with different patterns. A single "Create" flow (poll / prediction / challenge / sponsored) with the same block editor and preview would make phone publishing simpler.
5. **Leftover code**: the old Express `server/` folder (19 tracked files), `client/src/api.ts` and `client/src/pages/AdminPage.tsx` are unused. `README.md` ends with a stray UTF-16 line that makes git treat it as binary.

## 5. Reusable components and structures

- `FeedPage` scroll/snap/infinite-load logic, `FeedCard` action rail, `AudioStory`, `ShareSheet`, `PovSheet` pattern (private text + AI summary) for prediction reasoning.
- `lib/play.ts`, `lib/adminPlay.ts` RPC wrappers; `lib/track.ts` event batching.
- Admin `ui.tsx` (Panel, StatTile, Toggle, Segmented, EmptyState, useLoad), `charts.tsx`, `PollMediaSection` (becomes one block editor section), `PlayAdmin` managers.
- Database: `polls`/`poll_options`/`votes`, `predictions`/`prediction_options`/`prediction_entries`, `challenges*`, `notifications`, `user_events`, `private.user_badges`, `private.period_start`, the `pov-summary` Edge Function pattern.
- Research surveys already cover "sponsored survey"; no new table needed.

## 6. Database changes required (all additive, backward compatible)

| Change | Why | Notes |
|---|---|---|
| `polls.content_blocks jsonb` (ordered list of `{type, enabled, ...}`) and `polls.layout text` | Flexible builder, per-slide layout | Existing columns (image, video, audio, captions, context) stay and are used when `content_blocks` is empty, so the 40 current polls keep working |
| `polls.poll_format text` (`choice`, `yes_no`, `image_choice`), `poll_options.image_url text` | Poll formats, image options | Default `choice` |
| `predictions.format text`, `predictions.config jsonb` (min, max, step, unit, date range, items, scoring), `predictions.content_blocks jsonb`, `predictions.layout`, `predictions.confidence_enabled bool`, `predictions.scoring text`, `predictions.reveal_crowd text` (`after_entry`, `after_lock`, `after_result`), `predictions.resolved_value jsonb`, `predictions.resolved_by uuid`, `predictions.poll_id`/`option_id` (for poll-percentage), `predictions.league_id` | Prediction engine, auditability | Existing predictions default to `format='choice'` |
| `prediction_entries.answer jsonb`, `confidence smallint`, `reason text`, `reason_public bool`; `option_id` becomes nullable | Non-choice answers, confidence, explanation | Existing rows unchanged; a check keeps "exactly one of option_id / answer" |
| `prediction_leagues` (week, title, required count, gift fields, confirmed flag) | Weekly league | Reuses leaderboard functions with a league filter |
| `battles` (prediction, creator, opponent, invite code, status) | Head-to-head | Entries stay in `prediction_entries`; a battle only pairs two people |
| `missions`, `mission_completions` | Missions | Progress computed from existing entries; completions stored so points are awarded once |
| `achievements` (catalogue) and `user_achievements` (unlocked_at, seen_at) | Badge unlock moment | Replaces the computed badges, with a backfill |
| `profiles.avatar_url` (exists, unused) + `avatars` bucket | Avatar upload | Small images only, owner-write policies |
| `poll-media` bucket for video (short MP4/WebM) and extra images | Video upload, media library | See section 7 on size limits |
| `povs.is_public bool`, `povs.published_at` | Optional public POVs | Only if you approve the conflict resolution in section 8 |
| `admin_audit_log` | Auditable resolution and admin actions | Written by admin functions |
| `profiles.is_blocked bool` | User management | Blocked users cannot vote, predict or post |
| Indexes on the 17 unindexed foreign keys | Performance advisor findings | Pure additions |

No existing table is duplicated or dropped.

## 7. Security and performance issues found

1. **Guest voting is broken in production.** Anonymous sign-ins are disabled in Supabase Auth, so `signInAnonymously` returns 422 and nobody can vote, like, save or predict without an account. Fix: Supabase → Authentication → Sign In / Providers → enable Anonymous sign-ins (a dashboard setting; I cannot change it from here).
2. **No admin account exists.** Admin screens cannot be used until one is created and promoted.
3. **AI summaries need `ANTHROPIC_API_KEY`** as an Edge Function secret (both functions).
4. **Resolution is not fully auditable**: no `resolved_by`, no audit log.
5. **Public buckets allow listing** of every file name (the public `select` policy). Low risk (media is public anyway) but a media library should list through an admin-only function instead.
6. **Every feed slide stays mounted** (see 4.2).
7. **17 unindexed foreign keys** and 3 tables with two permissive `SELECT` policies (advisor warnings; minor at current scale).
8. **Video is any https URL**: hotlinking third-party files can break or be swapped. Uploading to our own bucket is safer; Supabase's default per-file limit is 50 MB, which suits 15–30 s clips but not long videos. Large video would need a video host (e.g. Mux / Cloudflare Stream), which is a paid service decision for you.
9. **Audio length** (15–20 s) is guidance only; duration can be checked in the browser at upload, not trusted on the server.
10. Unused legacy `server/` code is still tracked in git (no secrets found in tracked files; `.env` is ignored).

## 8. Risks and conflicts

- **Public POVs vs. the previous brief.** The previous brief said individual POVs must never be shown publicly. This brief allows publishing "if the user explicitly chooses". Safest resolution: an opt-in "Publish my reason" checkbox (off by default), published reasons go through admin approval before anyone sees them, shown without names (or with display name only if the user also opts in), and the AI summary continues to use all visible reasons. Needs your decision.
- **Confidence scoring fairness.** "More points for more confidence" with no penalty is gameable (everyone picks 100%). A fair option is a proper scoring rule, where honest confidence earns the most on average. Proposed default: confidence is shown but does not change points; admins can switch a prediction to "calibrated" scoring with the formula printed on the slide. Needs your decision.
- **Accuracy-based ranking.** Ranking by raw accuracy favours people with 3/3 correct over 40/50. Proposed: rank by points, show accuracy, and add an "accuracy" tab that uses a smoothed accuracy `(correct + 2) / (resolved + 4)` with a minimum number of resolved predictions. Needs your decision.
- **Battles and anonymous users.** A guest's identity lives in one browser. Battles can be created and joined as a guest via an invite link, but history and points only follow people who create an account. Clearly stated on the battle screen.
- **Design overhaul vs. "do not replace the existing design".** The proposal keeps the brand colours, fonts, feed mechanics and action rail, and adds layouts. Inner pages get a flatter editorial treatment. I recommend approving visual concepts before building (Phase 1, step 1).
- **Breaking changes to watch.** `get_feed`, `prediction_json`, `submit_prediction`, `admin_save_prediction`, `get_my_points` and `get_leaderboard` change shape; every change is versioned in a new migration and covered by the PGlite tests (38 today). The 40 existing polls must render identically before the new layouts are switched on.
- **Performance targets** can be measured (Lighthouse with mobile CPU/network throttling, and the browser pane), but not on a physical mid-range Android phone from here. I will report measured numbers, not claims.
- **Prizes and gifts**: Terms are drafts; get a legal review before running prizes, leagues with gifts or sponsored campaigns.

---

## 9. Implementation plan

### Order (each step ends with tests, a build, and a browser check on mobile and desktop)

**Phase 0: blockers and clean-up (small)**
1. You: enable anonymous sign-ins, create the admin account, set `ANTHROPIC_API_KEY`.
2. Me: remove the unused `server/`, `api.ts`, `AdminPage.tsx`; fix the README encoding; add the missing FK indexes; add `resolved_by` and `admin_audit_log`.

**Phase 1: design system, feed, builder, formats**
3. Visual concepts: one page showing the slide layouts (photo, video, audio/editorial, text poster, prediction match-up, result reveal) on phone and desktop, for your approval before code.
4. Design tokens and shared motion utilities (CSS only): type scale, spacing, the layout primitives, entrance/press/reveal animations, reduced-motion fallbacks.
5. Content blocks: migration, renderer (`SlideRenderer` with one component per block), legacy fallback, Read more, sources, extra images.
6. Feed: virtualised slides (active ±2), mixed feed of polls and predictions (`get_feed` returns both kinds).
7. Poll formats: YES/NO, multiple choice, image options; animated result bars.
8. Prediction formats: winner, YES/NO, multiple choice, score ranges, exact number, numeric range, exact score, date, percentage, ranking (drag with pointer events plus up/down buttons for accessibility; no library), each with server validation and scoring.
9. Admin "Create" flow: one editor for poll / prediction / challenge / sponsored, block editor with add / remove / reorder / toggle, media upload (image, video, audio), live phone and desktop preview, draft / schedule / publish / archive. Media Library.

**Phase 2: confidence, history, reveal, points, achievements**
10. Confidence meter and scoring modes.
11. Prediction history, result reveal and recap, community comparison with the admin-controlled reveal timing.
12. Stored achievements with unlock animation; streaks.

**Phase 3: competition**
13. Head-to-head battles.
14. Weekly prediction league; category expertise and category leaderboards; accuracy tab.
15. Missions.
16. Weekly challenge redesign as a game-show flow (the rules and data model already exist).
17. "Explain your prediction" and optional public POVs (if approved).

**Phase 4: insights**
18. New analytics events and reports (prediction views, confidence, result views, returning users, category engagement, accuracy).
19. AI collective insights extended to prediction reasoning (same rules: real submissions only, threshold, labelled).
20. User management in admin; profile avatar upload.
21. Performance pass with measured LCP / INP / CLS.

### Files to modify

`pages/FeedPage.tsx`, `components/FeedCard.tsx` (becomes a thin wrapper over `SlideRenderer`), `lib/data.ts`, `lib/play.ts`, `types.ts`, `pages/PredictPages.tsx`, `pages/ChallengePages.tsx`, `pages/ProfilePage.tsx`, `pages/PlayPages.tsx`, `components/Shell.tsx`, `index.css`, `admin/PollForm.tsx`, `admin/PollMediaSection.tsx`, `admin/PlayAdmin.tsx`, `admin/AdminApp.tsx`, `admin/EventInsightsPage.tsx`, `lib/adminPlay.ts`, `lib/track.ts`, `supabase/tests/*`, `README.md`.

### New components (planned)

- Public: `slides/SlideRenderer`, block components (`HeadlineBlock`, `ContextBlock`, `ReadMoreBlock`, `ImageBlock`, `GalleryBlock`, `VideoBlock`, `AudioBlock`, `SourcesBlock`, `InfoBlock`), `interactions/` (`ChoiceVote`, `ImageChoice`, `WinnerPick`, `NumberInput`, `RangePick`, `ScorePick`, `DatePick`, `PercentDial`, `RankOrder`, `ConfidenceMeter`), `ResultReveal`, `PredictionRecap`, `BadgeUnlock`, `StreakMeter`, `BattlePage`, `LeaguePage`, `MissionsPanel`.
- Admin: `create/ContentEditor`, `create/BlockEditor`, `create/SlidePreview`, `create/PredictionFormatEditor`, `MediaLibrary`, `UserManagement`, `LeaderboardAdmin`.

### Migrations (planned, in order)

`20261217000001_cleanup_indexes_audit.sql`, `…02_content_blocks.sql`, `…03_prediction_engine.sql`, `…04_media_bucket.sql`, `…05_achievements_streaks.sql`, `…06_battles_leagues_missions.sql`, `…07_public_povs.sql` (if approved), `…08_analytics_events.sql`, `…09_user_management.sql`.

### Must be preserved

Voting rules and anti-abuse limits, vote counts and results, the 40 existing polls and their media, POV privacy and the AI-summary threshold, prediction deadline locks and server scoring, the 20-question rule, share counting, analytics events, the Business Insights Studio and client portal, research surveys, admin routes, the existing tests.

### Dependencies

None required. Animations with CSS transforms/opacity and small SVGs; drag-to-rank with pointer events; date input with the native picker styled. Optional, for testing only: Lighthouse CLI to measure performance (not shipped to users).

---

## 10. Decisions needed from you

1. Approve the phase order (or reprioritise).
2. Public POVs: opt-in + admin approval (recommended), or keep all POVs private.
3. Confidence: display-only by default with optional calibrated scoring (recommended), or another formula you prefer.
4. Leaderboard: points ranking + separate smoothed-accuracy tab (recommended).
5. Video: upload short clips (≤50 MB) to Supabase Storage (recommended for now), or use a paid video host.
6. Visual concepts first (recommended), or go straight to code.
