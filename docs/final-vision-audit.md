# KyaBolte: audit and plan against the final product vision

Date: 16 December 2026. Branch `admin-analytics-studio` (commit `e1003e9`). Live Supabase project `sreijumnfhtddwbnfzkz` (19 migrations applied).

This is an audit only. No code or data was changed. It compares the current app with the "Final product vision" brief and its three-screen design reference (main poll, results, All Opinions). Paths are relative to `client/src` unless they start with `supabase/`.

---

## Summary

The app is further along than the brief assumes. The vertical feed, blind voting, the 3D flip into results, the right-hand rail (Like, Save, Share, Next), the four-tab bottom bar, 11 prediction formats, the 20-question weekly challenge, the content-block builder and a phone-friendly admin are all built and work.

There are three big gaps:

1. **The look does not match the reference.** The code uses tangerine (`#ff5a1f`), cocoa and teal on a cream page, with a tilted yellow "stamp" around the question. The reference uses deep green, cream and yellow. This is a re-theme of tokens and a few components, not a rebuild.
2. **POVs work very differently from the brief.** Today a reason is private by default. A voter can tick a box to show it without a name. Public reasons go live at once with no approval. There are no likes, no reports, no avatars or names, no "All Opinions" screen, no filters and no sorting. The brief's opinion system is the largest piece of new work.
3. **Moderation, abuse resistance and retention analytics are thin.** There is no report button, no pending or approval queue, no way to suspend a user, and no D1/D7/D30 retention or video events. Duplicate votes are easy from a new incognito window.

Audio is also used throughout the code and must be removed.

---

## A. Already implemented and working

| Area | What works | Where |
|---|---|---|
| Vertical feed | Full-screen snap scrolling, one question per slide, keyboard and button navigation, infinite loading, deep links `/p/:slug`. Only the slides near the screen are rendered; far ones become empty frames. Polls and predictions are mixed in one feed. | `components/Feed.tsx`, `pages/FeedPage.tsx` |
| Header and chips | Logo with tagline, search, notification bell. Chips for For you, Trending, Popular and each category. | `pages/FeedPage.tsx:81-110` |
| Blind voting | Counts and the result side are returned only after you vote or the poll closes. One vote per identity (unique poll + user), server-side checks, per-IP limits. | `supabase/migrations/…second_side.sql:236`, `cast_vote` |
| One-tap vote, no dialog | Tapping an answer votes. The double-tap guard stops two votes being sent. The flip starts only after the server accepts the vote. | `components/FeedCard.tsx:107-123` |
| Results flip | Y-axis 3D turn, 520 ms, card size fixed, no bounce, `prefers-reduced-motion` respected. | `index.css` (`.flip`), `FeedCard.tsx` |
| Results side | Your answer marked, % bars with counts, total votes, a "majority / minority" line, Share result, Change vote (when allowed), admin after-vote blocks. | `components/slides/SlideBack.tsx` |
| Right rail | Like, Save, Share, Next with labels, 44 px targets. | `FeedCard.tsx:184-212` |
| Bottom navigation | Home, Explore, Predict, Profile on phones. | `components/Shell.tsx:41-46` |
| Media | Image and video. Video plays muted only on the slide on screen, pauses when off screen or when the tab is hidden, and only nearby slides load it. | `FeedCard.tsx:345-376` |
| No replies | No reply, thread or nested comment exists anywhere in the code or the database. | checked in all migrations and the client |
| Guest-first | Anonymous Supabase sign-in on the first action. Signing up upgrades the same account, so votes are kept. No signup popups anywhere. | `lib/auth.tsx:60-71` |
| Explore | Search (debounced) across questions, topics and predictions. Trending, Most voted, Newest, Most discussed. Category chips, empty and error states. | `pages/ExplorePage.tsx` |
| Predictions | 11 formats: winner, yes/no, multiple choice, score ranges, custom, exact number, numeric range, percentage, exact score, date, ranking. Lock enforced on the server, admin-only resolution with a required note and https source, server-side scoring, `resolved_by` and audit log. Crowd split hidden until the configured moment. "No money, no stakes" wording. | `lib/predictFormats.ts`, `components/predict/*`, `…prediction_engine.sql` |
| Weekly challenge | Exactly 20 questions enforced, progress bar and jump grid, draft saved, score and rank, rules, eligibility, a prize shown only when the admin confirms it, winners, answer review. Guests can play but are not ranked. | `pages/ChallengePages.tsx`, `…public_features.sql` |
| Leaderboard | Week, month, all time; accounts only; minimum of 3 resolved predictions. | `pages/PredictPages.tsx:205-279` |
| Admin | Usable on a phone: bottom bar, a Create button and a "More" sheet. Polls can be drafted, scheduled, published, unpublished, archived, duplicated and deleted. Featured, category, image upload, video upload up to 50 MB, content blocks (add, remove, hide, move up or down), a phone/desktop and before/after preview, and a Media Library. | `admin/*` |
| Analytics | Sessions, DAU/WAU/MAU, funnel, devices, sources, live votes, trending, weekly retention cohorts. Server checks that vote, POV, like, save, prediction and challenge events match real rows. | `admin/OverviewPage.tsx`, `AudiencePage.tsx`, `…analytics.sql` |
| Security basics | RLS on all 37 tables. Every SECURITY DEFINER function sets `search_path` and checks the admin role. No service-role key in the client. Storage uploads are admin-only. | migrations |

## B. Partially implemented (needs improvement)

| Item | What is there | What is missing | Where |
|---|---|---|---|
| **Visual identity** | Dark immersive slides, cream answer slabs, yellow accents, large photos with scrims. | Green primary, the reference's layout. Today the question sits in a tilted yellow "stamp" with an orange shadow, not large white text with a yellow divider. Buttons are tangerine. Inner pages are cream. Category backdrops are teal and orange (`FeedCard.tsx:33-42`), not the green / blue / brown / plum scheme. | `index.css @theme`, `FeedCard.tsx`, `SlideBack.tsx`, `Shell.tsx` |
| Main poll layout | Category chip, Featured chip, question, context block, answers, "Be the first to vote". | The yellow divider under the question, the "A / B" dark key style of the reference, and placement that matches the reference. | `FeedCard.tsx:274-316` |
| Results screen | Everything except the community part. | "You voted: X" confirmation pill as in the reference, yellow bars (today peach and mint), the "Top Opinions" cards and the "See All Opinions (n)" button. | `SlideBack.tsx` |
| **Fabricated numbers** | Test polls have a "Show simulated result" button with made-up counts, labelled as such. | The brief says never to show invented counts. It should be admin-preview only. | `SlideBack.tsx:634-643`, `poll_reveals.simulated_counts` |
| Small samples | Summary text needs at least 20 votes. | Percentages show from 1 vote with no warning. Needs an "Early result: only n votes so far" label under a threshold. | `lib/results.ts:31`, `SlideBack.tsx` |
| Explore | Trending, popular, newest, categories, search. | Collections, pagination ("show more"), filter state kept in the URL, links that do not reload the whole page. | `pages/ExplorePage.tsx:20, 56, 146` |
| Predictions | All formats and rules. | Live countdown and "closing soon". The slide says "Closed" for both locked and cancelled predictions. **An admin can reopen a locked prediction** by setting a new deadline after entries exist (`…prediction_engine.sql:553, 596`). No "lock now" button. | `PredictionSlide.tsx:61`, `admin_save_prediction` |
| Weekly challenge | Complete flow. | A clear message when a challenge does not have 20 questions (the Start button just disappears). Countdown. An in-app confirm instead of `window.confirm`. **Your score is returned while the challenge is open**, so throwaway guest sessions can probe the answers (`…public_features.sql:892`). | `ChallengePages.tsx:133, 184, 239` |
| Profile | Name, points, badges, challenge history, vote history, data download, delete. | Avatar, password reset, a gentle signup prompt after a few votes (only when an account feature is tapped). The 5-tile link grid is cramped at 320–375 px. | `pages/ProfilePage.tsx:275` |
| Navigation on phones | 4 tabs. | Challenge, Leaderboard, Saved and Notifications are only reachable from Profile tiles. The bell exists only on the feed. `Shell` reads `window.location` instead of `useLocation`, so the active tab can go stale. | `Shell.tsx:57` |
| Duplicate-vote protection | Unique vote per user, IP limits. | Every incognito window is a new guest. The IP hash uses the first `x-forwarded-for` entry, which a client can set, and when no IP is found all limits are skipped (`…schema.sql:162-163, 470`). No bot protection on anonymous sign-in. | `cast_vote` |
| Moderation | Admin can hide or show a reason, per poll. Hide/show is logged. Regex screening for links, emails, phone numbers and repeated characters. | Everything else (see section C). | `admin/PlayAdmin.tsx:49-136`, `pov_problem` |
| Analytics | Events listed above, weekly cohorts. | D1/D7/D30 retention, video play and completion, next poll opened, POV expanded, POV liked, All Opinions opened, user returned, comparisons such as "readers of opinions vs. voters only". `track_events` accepts any made-up device id, so DAU can be inflated. | `lib/track.ts:16-28`, `…analytics.sql` |
| Admin polish | Works on a phone. | `window.prompt` and `window.confirm` for "announce results" and deletes. The poll form's action bar overlaps the sidebar by 16 px on desktop (`PollForm.tsx:779` uses `md:left-60`, sidebar is `w-64`). | `admin/PlayAdmin.tsx`, `PollForm.tsx` |

## C. Missing

**Community opinions (brief part 5)**
- Public opinion cards with avatar, display name, time, text, like count, like button and report option.
- "Top opinions" (2–3) on the results side, mixing views from different answers.
- The **All Opinions screen**: back button, poll summary with real percentages and total votes, filters "All / Option A (n) / Option B (n)…", sort Popular or Newest, opinion cards, and the bottom composer for your own opinion only.
- Opinion likes (table, function, counts).
- User reports (table, function, reason).
- Moderation statuses: pending, approved, rejected, flagged, hidden (today only visible/hidden).
- Automated screening beyond regex: a profanity and slur word list for Hindi, Hinglish and English, threats, doxxing patterns.
- Admin moderation queue: Pending, Flagged, Reported, Approved, Rejected, Suspended users, history with reasons.
- Strikes, warnings and suspensions for repeat offenders, enforced in the database.

**Other**
- Video analytics (played, completed) and the retention metrics in part 15.
- Explore collections.
- Avatar upload, password reset.
- Leaked-password protection is off in Supabase Auth (a dashboard switch).
- An admin account. None exists, so the admin panel has never run against live data.

## D. Existing functionality to remove or change

| What | Where | Proposal |
|---|---|---|
| **Audio stories** (player, captions, audio layout, upload, admin audio section, Media Library audio tab, audio analytics) | `components/AudioStory.tsx`; `FeedCard.tsx:5, 46-57, 87, 296`; `admin/PollMediaSection.tsx:23, 46-100`; `admin/PollForm.tsx:90, 94, 319, 418, 635`; `admin/MediaLibrary.tsx`; `lib/adminPlay.ts:138-142, 206-261`; `lib/data.ts`, `types.ts`, `lib/track.ts`, `lib/analytics.ts`, `admin/AudiencePage.tsx:33`; `index.css` (`lagoon` audio colours) | Remove from the client. In the database: stop accepting audio in `admin_save_poll_media`, move the 15 audio test polls to the image or poster layout, keep the old columns for one release, then drop them and the `poll-audio` bucket in a later migration. |
| Voice test files | `client/public/test-media/voice/` (15 .m4a), `client/public/demo-media/voice/` (30 .wav), `supabase/demo/make-voice.ps1`, `voice-captions.json`, test-content builders | Delete. |
| Private reasons and the opt-in "show without my name" checkbox | `components/PovSheet.tsx`, `SlideBack.tsx` Community block, `submit_pov` | Replace with the public, moderated opinion system. (Live data has 0 POVs, so nothing is lost.) |
| Simulated results on test polls | `SlideBack.tsx:634-643` | Keep only in the admin preview. |
| Tangerine, cocoa and teal theme | `index.css @theme`, hard-coded hex values in components | Re-theme to green, cream and yellow. |
| Test content shown publicly | `app_settings.show_test_content = true` | Fine during development; switch off before launch (one toggle on the admin Test content page). |

**Not in the brief, recommend keeping untouched:** the sponsored research product (`/r/:slug`, `/reports/:token`, `/client/*`, Business Insights Studio). It is separate, works, and is kept apart from public polls. Removing it is not needed for this plan. The AI "Why people chose" summary can stay as an optional, labelled block once public opinions exist.

---

## Implementation plan

Each stage ends with: database tests (PGlite), type check, build, a browser check at phone (375 px) and desktop widths, and a short report. Migrations are additive and backward compatible. Nothing goes to the live Supabase project without your OK for that stage.

### Stage 1: Core poll experience and the new look

- **Theme tokens** in `index.css`: green `#003B2F` (plus a darker and lighter step), cream `#FFF4DF`, yellow `#FFC928`, white text. Category backdrops: green (default and most topics), deep blue (technology, education, science), warm brown (relationships, lifestyle, culture), deep plum (entertainment). Mapping comes from the category, never random. Replace hard-coded hex values in components.
- **Poll slide** (`FeedCard.tsx` Front): large image on top with a dark gradient, Category and Featured chips, large white question, yellow divider, short context, cream "A / B" answer slabs, "Be the first to vote" / vote count line. Drop the tilted stamp.
- Header, chips, rail and bottom bar restyled to the reference. Bell available on all main pages.
- Inner pages (Explore, Predict, Profile, Challenge) move from cream to the green theme with cream cards, so the app reads as one product.
- Risk: visual only; the feed logic and data are unchanged. I will compare screenshots against the reference before moving on.

### Stage 2: Results and the flip

- Keep the existing flip (already 520 ms, Y-axis, reduced-motion safe). Restyle the back to the reference: "You voted: X" pill, yellow bar for the leading answer and grey for the rest, % and total votes.
- "Early result" label under a threshold (proposed: fewer than 20 votes, using the existing `min_votes_for_summary` setting).
- Simulated results only in admin preview.
- Loading, failure and retry states on the results side.

### Stage 3: Community opinions and All Opinions

Database (one new migration):
- `povs.status`: add `pending`, `approved`, `rejected`, `flagged`; map existing `visible` → `approved`. Add `like_count`, `report_count`, `moderated_by`, `moderated_at`, `moderation_reason`. Remove the private/public distinction: every approved opinion is public.
- New `pov_likes (pov_id, user_id)` and `pov_reports (pov_id, user_id, reason, created_at)`, each unique per user.
- New `pov_moderation_log` (or reuse `admin_audit_log`, which already logs POV hide/show: I recommend reusing it).
- `profiles`: `strike_count`, `restricted_until`, `suspended` (checked by `submit_pov`, `cast_vote` and the like functions).
- Functions: `submit_pov` (screening → approved / pending / rejected), `get_povs(poll, option filter, sort, page)` returning only approved rows with display name and avatar, `set_pov_like`, `report_pov` (auto-flag and hide at N reports), `admin_moderate_pov`, `admin_restrict_user`. RLS keeps `povs` admin-only; the public reads only through these functions.
- Screening: the current regex checks plus a word list (English, Hindi, Hinglish) for abuse, slurs and threats, and patterns for doxxing (addresses, ID numbers). A clear match is rejected with a reason; a borderline match goes to pending for a human.

Client:
- Results side: 2–3 top opinions (by likes, at least one from a different answer than yours when there is one), and the "See All Opinions (n)" button.
- New `pages/OpinionsPage.tsx` at `/p/:slug/opinions`, matching screen 3: back, poll summary, filters with counts, Popular/Newest, cards with like and report (no Reply, no reply counts), composer pinned to the bottom.
- Composer: available after voting (so each opinion is tagged with an answer and the filters work). The bottom field says "Share your opinion…", never "Reply".
- Admin: a Moderation section with tabs Pending, Flagged, Reported, Approved, Rejected, Suspended users and History, with approve, reject (with reason), restore and restrict actions. Mobile first.

### Stage 4: Feed performance on mobile

- Already rendered as a window around the active slide and videos already pause. Add: fixed media dimensions so nothing jumps, `loading="lazy"` and `fetchpriority` on images, a check that there are no nested scroll conflicts between the result side and the feed, a 20+ slide scroll test, and measured LCP / INP / CLS with mobile CPU and network throttling (not on a physical phone, which I cannot reach from here).
- Remove audio (section D) in this stage, since it touches the same files.

### Stage 5: Guest experience and voting security

- Take the client IP from a header the client cannot forge (the last proxy-added entry, not the first). Do not skip limits when no IP is found; fall back to a stricter per-user limit.
- Bot protection on anonymous sign-in with Supabase's built-in CAPTCHA support (Cloudflare Turnstile is free; it needs a site key from you and a dashboard switch). Invisible for most people.
- Rate limits on likes, opinion likes and reports.
- Stop returning challenge scores before results are announced.
- Block reopening a prediction once it has entries and its deadline has passed.
- A gentle signup prompt only when someone taps an account-only feature (leaderboard rank, cross-device saves), never before voting.
- You: turn on leaked-password protection, create the admin account.

### Stage 6: Admin panel

- Remove the audio section, fix the sidebar overlap, replace `window.prompt` / `window.confirm` with in-app dialogs.
- "Lock now" for predictions. Clear warning when a challenge does not have 20 questions.
- Analytics: D1 / D7 / D30 retention, video completion, opinion metrics, and the "opinion readers vs. voters only" return-rate comparison. Every number from real data; empty states when there is none.

### Stage 7: Explore

- "Show more" paging, filters in the URL, in-app links, and admin-defined collections (a small `collections` table, or a tag on polls: I recommend a tag to avoid a new table).

### Stage 8: Predictions

- Live countdown, "closing soon", distinct Locked / Cancelled / Resolved states, restyle to the new theme. Logic is already complete.

### Stage 9: Weekly challenge

- Countdown, in-app submit confirm, restyle, a clear "results announced" moment. Legal review of prize terms before any public prize (your action).

### Stage 10: Analytics and retention

- New events: `next_poll_opened`, `pov_expanded` (All Opinions opened), `pov_liked`, `pov_reported`, `video_played`, `video_completed`, `user_returned`, `prediction_resolved_viewed`. Server-side check that device ids come from a real session to reduce fake DAU.
- Reports for the part 15 metrics: first-visit vote rate, votes per session, results-to-next rate, opinion reading and submission rates, share rate, D1/D7/D30, prediction return rate.

### Files to modify (main ones)

`index.css`, `components/Shell.tsx`, `pages/FeedPage.tsx`, `components/FeedCard.tsx`, `components/slides/SlideBack.tsx`, `components/slides/PollOptions.tsx`, `components/slides/PredictionSlide.tsx`, `components/Feed.tsx`, `components/PovSheet.tsx` (replaced), `lib/play.ts`, `lib/data.ts`, `lib/track.ts`, `types.ts`, `pages/ExplorePage.tsx`, `pages/PredictPages.tsx`, `pages/ChallengePages.tsx`, `pages/ProfilePage.tsx`, `admin/PollForm.tsx`, `admin/PollMediaSection.tsx`, `admin/MediaLibrary.tsx`, `admin/PlayAdmin.tsx`, `admin/AdminApp.tsx`, `admin/AudiencePage.tsx`, `lib/adminPlay.ts`, `lib/analytics.ts`, `supabase/tests/*`.

### New files

`pages/OpinionsPage.tsx`, `components/opinions/OpinionCard.tsx`, `components/opinions/OpinionComposer.tsx`, `components/opinions/TopOpinions.tsx`, `admin/ModerationPage.tsx`, migrations `…_opinions_moderation.sql`, `…_remove_audio.sql`, `…_abuse_hardening.sql`, `…_retention_events.sql`.

### Risks

- The re-theme touches almost every screen. Mitigation: tokens first, then screen by screen, with before/after screenshots.
- Changing `submit_pov` and `poll_json` changes their output. The 38 PGlite tests cover them and will be updated in the same migration.
- Two older migrations patch functions by text replacement (`…second_side.sql:63-74, 304-315`). New migrations will redefine those functions in full instead.
- CAPTCHA adds a dependency on Cloudflare Turnstile (free) and a dashboard setting.
- Word-list moderation will miss things and catch some innocent text; the pending queue and reports are the safety net.

---

## Decisions needed from you

1. **Names on opinions.** The reference shows avatar and name. Guests have no name. Proposed: account holders show their display name and avatar; guests may post as "KyaBolte user" with an initial avatar, or must sign up to post. Which?
2. **Approval before publishing.** Proposed: opinions that pass automated screening appear at once (counted as approved); borderline ones wait for a human; N reports (proposed 3) hide an opinion until reviewed. Or: every opinion waits for a human.
3. **Vote before posting.** Proposed: you must vote before posting an opinion, so it is tagged with your answer and the filters work.
4. **Research product.** Keep it as is (recommended), hide it, or remove it.
5. **Bot protection.** OK to add Cloudflare Turnstile to guest sign-in?
6. **Order.** Approve the 10-stage order above, or reprioritise.
