# AGENTS.md

This file provides guidance to LLMs when working with code in this repository.

## Project Overview

traverse is an executive-function support app built for people who struggle with task initiation, sequencing, and transitions. It is not a productivity app — the goal is daily stability, not output-maxing. The core product centers on chain-first daily planning around real anchors and constraints.

**Calm over complete.** On a good day the user shouldn't need the app at all. Features can be many, but each one stays quiet until it helps: no new questions, cards or lines by default, controls folded away, sensible guesses pre-filled. Never plan more of someone's day than they asked for, and never turn traverse into an optimisation app (no scores, targets, efficiency or "make the most of your time").

**Stack:** Astro (SSR, Vercel adapter) + React + TypeScript + Tailwind CSS, backed by Supabase (PostgreSQL + RLS). Deployed on Vercel.

## Common Commands

- `npm run dev` — Start Astro dev server (localhost:4321)
- `npm run build` — Production build
- `npm run format` — Prettier format all files
- `npm run format:check` — Check formatting without writing
- `npm run typecheck` — TypeScript, strict; must be clean (CI checks it)
- `npm test` — Run all tests (Vitest, single run)
- `npm run test:watch` — Run tests in watch mode
- `vitest --run path/to/file.test.ts` — Run a single test file
- `npm run db:reset` — Reset local Supabase database
- `npm run db:generate-types` — Regenerate `src/types/supabase.ts` from Supabase schema (update project ID first)

## Architecture

### Rendering Model

Astro runs in full SSR mode (`output: 'server'`). Pages are `.astro` files that can embed React components with `client:load` or `client:idle` directives. API routes live under `src/pages/api/` as Astro API routes exporting `GET`/`POST`/etc.

Keep `compressHTML: true` in `astro.config.mjs`: Astro 7's default drops the space between text and a link on the next line. Tailwind 3 runs through `postcss.config.mjs`. `overrides` in `package.json` pins patched versions of nested packages; remove one once its parent asks for a safe version itself.

### Path Aliases

Configured in `tsconfig.json` and `vitest.config.ts`:

- `@/*` → `./src/*` (primary alias used throughout)
- `components/*`, `lib/*`, `types/*` also map into `./src/`

### Authentication — Two Patterns

1. **Server-side (API routes and middleware):** `createServerAuth(cookies)` from `src/lib/auth/simple-multi-user.ts` returns a `ServerAuth` instance. Call `serverAuth.requireAuth()` to get the authenticated user or throw. Access `serverAuth.supabase` for a user-scoped Supabase client. This is the pattern used in all API routes.

2. **Client-side (React components):** `AuthProvider` in `src/lib/auth/context.tsx` wraps the app. Use `useAuth()` to access user, session and auth actions.

`user_id` is always derived from the server session, never trusted from client payload.

### Middleware Flow (`src/middleware.ts`)

Every request goes through middleware that:

1. Classifies the route via `RouteClassifier` (static, public, protected)
2. Skips auth for static assets and public routes
3. For protected routes: checks Supabase auth → enforces onboarding completion → allows access (there is no billing gate)

### Core Domain: Chain-Based Execution Engine

This is the most complex subsystem. The mental model:

**Anchors** → **Chains** → **Commitment Envelopes** → **Time Blocks**

- **Anchors** (`src/lib/anchors/`): Fixed external commitments (class, appointment, etc.) extracted from calendar events or manually added. Classified by type: `class | seminar | workshop | appointment | other`.

- **Chains** (`src/lib/chains/`): Execution chains generated backward from anchor start time. Each chain contains a **commitment envelope** with five steps: `prep → travel_there → anchor → travel_back → recovery`. The `ChainGenerator` orchestrates this, incorporating travel duration, chain templates per anchor type, the user's own chain, and energy level.

- **Exit Gate** (`src/lib/chains/exit-gate.ts`): A boolean checklist (keys, phone, meds, bag, etc.) that must be satisfied before the user leaves for an anchor.

- **Plan Builder** (`src/lib/daily-plan/plan-builder.ts`, pure parts in `plan-blocks.ts`): anchors + chains, nothing else. It does not fill the day with focus blocks, meals, buffers or rest — free time stays free and the now engine decides what to show. Don't add filler back.
  - One day, in order: the user's chain runs **once**, before the first anchor (with a 45 min margin before leaving). Later anchors get only an exit gate before their trip, or a "Ready for X" step when there's no trip. Never repeat the personal chain per anchor.
  - Travel starts at the real leave time (anchor − travel). Two anchors in the same place with a short gap: stay out (no trip home and back). No recovery blocks are stored.
  - Anchors chosen in Plan are the day's anchors; calendar events only stand in for a day that was never planned.
  - Each anchor row in Plan carries its type (guessed from the title) and how late is ok (guessed from the type: appointment 0, class 10, other 5 min; `defaultLateOk`). Both are pre-filled so adding an anchor stays one step; the user changes them only if the guess is wrong. Today's late advice reads them.

- **Usual week** (`src/lib/anchors/usual-week.ts`, `/api/usual-week`, tables `usual_anchors` and `day_changes`): anchors that repeat on set weekdays (wall-clock HH:MM; the device turns them into instants, the server is UTC). Plan opens on the day as it stands (what was planned, else the usual week); each row is one summary line with its controls behind "change". "repeats" in the add card (or under "change" on a row; `RepeatPicker.tsx`) makes an anchor come back: this weekday, weekdays, weekends, every day, or picked days; changing a usual one asks "just this day" (default) or "from now on"; × on a usual one means "not this day" (with "it's on after all" and "stop repeating it"). A day nobody planned is planned on the device from the usual week (`src/lib/anchors/auto-plan.ts`), today on load and tomorrow in the evening; a planned day (even an empty one) is never touched. `manual_anchors.usual_anchor_id` links a planned anchor back.
- **Kinds of day**: work, off or rest, per weekday (`preferences.day_kinds`, default weekends off) and per date (`day_changes` with no anchor). Shown only in Today's date ("THU · 24 DEC · REST DAY", nothing on workdays); tapping the date changes today. Off days nudge up reasons to go out; rest days offer only basics (eat, outside, a film, a wash if asked), no intentions, no chain on an unplanned day, and the usual week isn't auto-planned. A soft anchor (`must_attend: false`, "no rush, just a reason to go out") never gets "late" advice. Keep this quiet: no extra cards or lines.
- **Your chain** (`src/lib/chains/routine.ts`, `/api/chain-routine`, Plan → "your chain"): the user's own steps, tiers (keystone / needed / if time), order and "after" links, stored in `preferences.chain_routine`. Replaces template personal steps; runs Today directly on no-plan days. Each step may carry a purpose, a why and a small version. New users build it on one screen from hand-written starter cards (`src/lib/chains/starter.ts`, Plan → "Build my chain" / "Suggest a step"): six usual steps come ticked (`DEFAULT_PICKS`), the keystone is guessed (shower, else dressed, else eat) and can be changed in a dropdown, each card's reason is behind a small "?", and one "Save my chain" saves it. The built chain follows an ordinary morning (each card's `order`: water, wash, teeth, dressed, eat, bag last), and a card another covers is left out (`coveredBy`: a face wash is the shower's small version). In the editor each step is one line; its controls are behind "change". Wherever the chain is shown (Today's steps, Plan's result, Settings) there's an "edit my chain" link to `/plan#chain`, which opens the editor. An edit made after the day was planned shows on Today at once (`withCurrentChain`, `src/lib/now/current-chain.ts`: ticks kept, no replanning; a finished chain stays finished). When time is short, Today offers small versions (`withSmall`, device-only for the day) before skipping. In "What can I skip?" each step is one row: a tap goes to its small version first, then skip, then back. The check at the door (exit gate, shown as "Check you have everything" or "Ready for X") can be done but never skipped, and "Leave house" is not a step: leaving is the leave-by time. "I'm ready, just need to leave" ticks the rest of the chain. There is no "declare a state" menu or "recalculate" button: the now engine already updates live.

### Daily Plan API

`POST /api/daily-plan/generate` is the primary entry point. Requires `wakeTime`, `sleepTime`, `energyState`. A day with no anchors still gets a plan. Every route is listed in `docs/API.md`; update it when a route changes. Regeneration is idempotent — existing plans for the same user/day are replaced.

### Now Engine (`src/lib/now/`)

The core of Today. Today asks `/api/daily-plan/mirror?date=` with the user's local date (the server is UTC), shows tomorrow's plan in the evening, and "End the day" closes the day on the device. `whatNow()` is a pure function: clock + optional state tap + anchors + chain steps + weekly intentions → next steps, the one time that matters (start-by / leave-by), free time as free time, a shortfall the user decides on, whether the chain is done or it's before the wake time, and one suggestion at a time (an intention or a basic: eat, step outside, clear a desk or table; in real free time also a park while it's light, a film in the evening (not near bed), a friend in the evening; held back when stuck) as its first physical step. Getting ready comes first: while the chain is open (`startWith`), Today leads with its first step ("Start with Bathroom"), not with free time, and suggestions wait for the first three hours after waking (unless stuck, or the user said "some of it"). A basic the chain already holds isn't suggested too (`coveredByChain`), a friend is only offered from 17:00, and "not for me" hides a basic for good on the device (`traverse.not-for-me`; brought back under "this week"). Under that first step, "finishing something first" lets the user pick 10, 20 or 30 minutes: Today then says "Finish up by 10:20", and after it "Time for Bathroom" (device-only, offered once per step, never a second delay). "Something else" never goes round: after three (`CHOICES_BEFORE_SMALLER`) it offers the smallest bit (`tiny`) of the first one, or "Leave it for now", which keeps suggestions away for an hour on the device. Doing the small bit never marks the whole thing done. "Can't get going?" walks body-first steps (`UNSTICK_STEPS`) before that one thing. The chain belongs to waking up, not to the anchor: three hours after waking (or "I'm up") with nothing marked, Today asks whether getting ready is done (`askChain`: already done / some of it / just got up) instead of listing brush-teeth at 3pm, and Plan shows a late chain as one "once you're up" block (`CHAIN_FRESH_MINUTES`). In real free time with the chain out of the way, Today asks once how the room and the person feel (`askReset`, device-only); only "a bit of a mess" / "grimy" bring cleaning or washing suggestions. If it feels fine, it is fine. Basics the user did ("done" / "already did it") rest on the device: eating and stepping outside come back after 3 h (breakfast, lunch and dinner each get offered), one-off resets not again that day. In the evening Today shows "tonight" (`sleep.ts`): the wake target is the usual wake time (or the one set when tomorrow was planned), moved only when an anchor needs the user up earlier (`wakeTarget`; the chain's spare time never pulls it earlier). Until the user picks one, every page uses `DEFAULT_WAKE`, and changing it in Settings also reaches days already planned with the old usual time (`currentPlanWake`); the sleep hours are the user's own (Settings → your rhythm, `src/lib/rhythm.ts`, `preferences.rhythm`, default 8, research floor 7). After the suggested time it says only what's still possible ("asleep in the next half hour still gives you 7 hours"). Never late, missed or should; nothing is recorded. When on time isn't possible, or an anchor has started with its leaving steps still open (overslept), the engine returns `late` and Today shows what leaving now looks like with advice by anchor kind (appointment: tell them; class: late still counts; call: join late), "On my way", "I'm there" and "Not going today", plus "a message you can send" (running late, or can't make it / rebook; `lateMessage`). "On my way" (also offered once ready and within 20 min of leaving, and as "Go as I am" when choosing what to skip) is device-only: Today shows only when they'll get there (`OnWayCard`) until they arrive, getting ready counts as over, and "not left yet" undoes it. An evening with nothing planned or usual tomorrow still gets a short tomorrow card (`OpenTomorrowCard`): nothing fixed, and the first step of the chain; if that couldn't be checked, it says nothing. The evening tomorrow card adds one plain line for anchors with travel: sort out anything unclear tonight (where, how, what to bring). Meds are not a chain step: each dose has the user's own time and words (Settings → meds, `src/lib/meds.ts`, `preferences.meds`). Today mentions a dose from 30 min before to 3 h after; "Taken" rests on the device for the day; evening doses still to come show on "tonight". No ramp, no counting. Today keeps the last copy of the day on the device (`traverse.mirror.<user>`, today's date only), opens on it at once and refreshes behind it; a failed refresh keeps what's on screen. Daylight comes from a rough location kept on the device (`daylight.ts`), never an API. Weather is opt-in (Settings → Weather, device-only, `weather.ts`): the browser asks Open-Meteo for the forecast at that rough place (~10 km), cached an hour; Today shows one line about rain, snow, ice, wind or heat around leave time, and wet weather soon drops the park and stepping-outside suggestions. traverse's server never sees the location. `inputFromTimeBlocks()` adapts persisted `time_blocks` (it collapses the plan builder's per-anchor duplicate prep chains into one activation chain). Read `docs/ARCHITECTURE_V3.md` before changing it; tests in `src/test/unit/now/` are real-day scenarios and define "correct".

### Settings and reporting

Settings holds only things that visibly change something: theme, your rhythm, meds, weather, calendar, travel, account. Calendar is one "Connect Google Calendar" button (when `GOOGLE_CLIENT_ID`/`SECRET` are set) plus "paste a link", with numbered steps per place (Google, Outlook, iPhone, timetable) and `wrongLinkHint` catching web-page links pasted instead of ICS ones. Outlook sign-in isn't offered (Microsoft's app registration needs an Azure account with a card on file); Outlook comes in by its ICS link. (Density, voice, time format, anchor-less days and motion were removed; their stored values are ignored.) Weather asks for location; if it's refused (iOS often refuses without asking) it explains how to allow it and offers "type your town" (Open-Meteo place search, from the browser). Every app page has a small "!" in the top corner (`components/tv/ReportProblem.tsx`) that posts a `problem` to `/api/feedback` with the page path. On iPhone/iPad Today shows a one-time "add to home screen" hint; elsewhere the browser's install prompt is used.

### Guests

"Try it without an account" at the bottom of sign-in (`GuestStart.tsx`, `src/lib/auth/guest.ts`) uses Supabase anonymous sign-in: a real private account with no email, so RLS and saving work unchanged. It only shows when anonymous sign-ins are on in Supabase. `StartButton.astro` on public pages follows the same setting: on, it says "no email needed" and opens the guest form (`/login?guest=1`). A guest adds a login in Settings › account (`GuestAccount.tsx`; same user id, nothing moves; Google needs "manual linking" on in Supabase). Guests have no "Sign out" (there'd be no way back in), and Today mentions adding a login once. `user.email` is empty for guests: never assume it. Sign out uses `scope: "local"`: it ends this device's session only.

### Offline

The service worker (`public/sw.js`) keeps the last `/today` page (dropped when a signed-out page loads) and hashed assets; everything else offline gets `public/offline.html`. Today reads the device's copy of the day, tomorrow's copy kept the evening before, or the user's chain (`traverse.routine.<user>`). Ticks go through the queue in `public/sw-register.js`. Plan and Settings need a connection. Never cache `/api/`.

### First run

Onboarding (`OnboardingPageContent`) is three swipeable slides, then three questions that each change something: usual wake time and sleep needed (saved as `preferences.rhythm`) and meds times (`preferences.meds`). Then Plan, where the chain builder opens on suggestions at the top for anyone without a chain. The guided tour (`components/tv/Tour.tsx`, `TOUR_STEPS`) starts on the first visit to Today and walks Today, Plan and Settings, lighting up real elements marked `data-tour-target` (a missing one gives a centred card; a folded one is opened). It explains anchors, the chain, the keystone and small versions, moves between pages (`?tour=N`), resumes from the device (`traverse.tour`), skips in one tap, and Settings can start it again. Plan also answers "What's an anchor?" and "What's a keystone?" inline. Don't add questions whose answers nothing reads. The card stays at the bottom; each target is scrolled into the room above it, and only the part in view is lit. Give each step its own target.

### No habits, no tracking

traverse is not a productivity or habit tracker. Habits (UI, API, Loop import, the D-1 "daily context") were removed; `/habits*` redirects to `/settings`, which points people who want a tracker to Loop Habit Tracker. Don't add streaks, scores or tracking back.

### Funding (no billing)

traverse is donation-funded. There is no trial, subscription or paywall, and access is never gated on billing state. Funding surfaces: the public `/support` page (no sign-in needed; linked from the landing footer, About and Settings) and one line in Settings. Links come from `PUBLIC_DONATION_URL` (comma-separated https links, named by `src/lib/donate.ts`). Do not add billing gates or pressure-style nudges.

### Site address

Never hard-code a domain. Use `siteOrigin()` / `siteUrl()` from `src/lib/site.ts`; `PUBLIC_SITE_URL` pins it, otherwise the request origin is used. Sitemap, robots.txt and llms.txt are generated (`src/pages/sitemap.xml.ts`, `robots.txt.ts`, `llms.txt.ts`) from `PUBLIC_PAGES` in `src/lib/site.ts`; every other page gets `noindex`. Public pages (home, about, clinical, compare, no-streaks, support, share, feedback, privacy) share `components/site/PublicFooter.astro`, so a new public page goes in `PUBLIC_PAGES`, the route classifier's public list, the footer and llms.txt. Every page's `<main>` has `id="main" tabindex="-1"` (the skip link in `Layout.astro` lands there). Known accessibility gaps are in `ACCESSIBILITY.md`; keep it true.

### Feedback and sharing

`/feedback` (public, no account) posts to `/api/feedback`, which validates with `src/lib/feedback.ts`, drops bot submissions (hidden field), rate-limits per IP, and inserts into `feedback`. That table is insert-only from the app (RLS: no select policy); read it in the Supabase dashboard. If `FEEDBACK_WEBHOOK_URL` (Discord or Slack) is set, each message is also posted there. `/share` offers the share sheet, copy, WhatsApp, text, email and a QR code for the plain home URL (no tracking parameters); the message is in `src/lib/share.ts`. Every page's link preview is `public/og.png` (1200×630).

### Countries

The evening list (`src/lib/now/evening.ts`, `EveningCard`) is device-only: up to three things, each with a small version. What was done clears at 5am, and undone things are never mentioned. Past bedtime it offers only small versions and says bed comes first. "Do it with someone" (`WithSomeone`) writes a message to a friend and never names the task in it.

Help lines live in `src/lib/regions/`, one file per country (`Region`: emergency line, urgent help, optional therapy and info links, and `checked` sources). The device guesses the country from its time zone; Settings and "can't get going" let the user change it (`traverse.region`, device-only). Anywhere without a file gets Find A Helpline and "call your local emergency number", never a guessed number. The public footer reads the host's `x-vercel-ip-country` header for that page only. Adding a country: `docs/REGIONS.md`.

### Abuse limits

Every `/api/` route is rate limited per address in middleware (`src/lib/net/rate-limit.ts`; tighter for feedback, account, export, generate, calendar). robots.txt refuses AI training crawlers (`src/lib/crawlers.ts`) and keeps search engines; every response carries `tdm-reservation: 1` (and `public/.well-known/tdmrep.json`). Don't log personal data: no `console.log` of emails or ids.

### Repository

Code is AGPL-3.0 (`LICENSE`); the name and the site's writing are covered by `TRADEMARKS.md`. Commits use Conventional Commits (`feat:`, `fix:`...) because release-please writes `CHANGELOG.md` and releases from them. Never add co-author or tool trailers to commits or pull requests. CI (`.github/workflows/ci.yml`) runs the type check, tests and a build on every pull request; `codeql.yml` scans the code.

### Database

- Supabase PostgreSQL with RLS enabled on all user-facing tables
- Migrations in `supabase/migrations/` (sequential timestamp naming)
- Generated types in `src/types/supabase.ts`
- Key tables: `profiles`, `user_preferences`, `daily_plans`, `time_blocks`, `exit_times`, `manual_anchors`, `usual_anchors`, `day_changes`, `calendar_events`, `calendar_sources`, `waitlist`. Habit and token tables are dropped by `20261220000000_drop_habits_and_tokens.sql`.

### Styling

The app is styled by `src/styles/tokens.css` (paper-and-ink "tv" design system: `--paper`, `--ink`, `--ink-soft`, `--ink-mute`, `--accent`, `--rule`...; Lamp is `[data-theme="lamp"]`, chosen in Settings and stored as `"lamp"`). Use the `tv-*` classes and these variables. `<body>` is paper (lamp if chosen). The old dark Tailwind theme (`--background`, `--surface`...) is legacy; don't build on it, and nothing should default to dark.

### Testing

Vitest with jsdom environment. Setup file at `src/test/setup.ts`. Tests are organized as:

- `src/test/unit/` — Unit tests
- `src/test/integration/` — Integration tests
- `src/test/e2e/` — End-to-end tests
- `src/test/performance/` — Performance tests

## Security Invariants

- All protected API routes must call `serverAuth.requireAuth()` and derive `user_id` from the returned user object
- All Supabase queries on user data must filter by `user_id`
- Error answers are written for people; the real error text is only logged on the server (`src/test/unit/error-leaks.test.ts`)
- RLS is enabled — but application-level scoping is still required as defense-in-depth
- The onboarding gate in middleware must not be bypassed in new routes unless explicitly exempt

## Current Focus

Active targets: the now engine and the Today page built on it (see `docs/ARCHITECTURE_V3.md`), Plan (manual anchors, chain steps), calendar sync, and Account/Settings. Modules like finance, health, and content exist in the schema but are out of scope for current reliability work.
