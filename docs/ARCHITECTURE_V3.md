# traverse — Architecture v3: the now engine

> Status: engine and Today page shipped on `claude/modest-pascal-la8nem` (Dec 2026).
> Supersedes the "fill the day with blocks" model for Today. Plan generation is unchanged.

## 1. The problem this solves

traverse worked for anchored days: you plan the night before, the chain is built backward from the
class, you know to wake at 6:41 and you go. It stopped feeling useful because:

1. **Today was a schedule, not an answer.** `plan-builder.ts` fills the whole day with blocks
   (chains, buffers, recovery, meals). Empty time became meaningless "rest" slots, and the page
   read like a forced to-do list.
2. **Multiple anchors broke it.** Every anchor got its own full prep chain, so a day with a
   lecture and a GP appointment listed "Shower" twice.
3. **Running late removed steps for you.** Triage and reality check decided what was dropped.
   Some of it was necessary.
4. **It ignored time of day and state.** A plan fixed at generation time can't respond to "it's
   14:10, I'm foggy and I haven't showered".
5. **Anchorless days had nothing.** "Follow the chain" isn't a reason to start. *The chain
   requires a purpose.*

## 2. The dilemma, and how it resolves

> Build a tool that doesn't demand from the user or live on their context, and still make it
> useful rather than a static page someone could rebuild in a day.

These are not in conflict once you **separate when input is asked from when it's used**:

| | When | What | Cost to the user |
|---|---|---|---|
| **Declared rarely** | weekly, or the night before (high capacity) | chain steps, anchors, intentions | a few minutes, when it's easy |
| **Read from the clock** | always | time of day, what's done | nothing |
| **Tapped in the moment** | optional, one tap | energy state | one tap, forgotten tomorrow |

**Non-extractive** means everything is declared by the user and owned by them, and nothing is
inferred, tracked behind their back or kept longer than needed. It does not mean "no data".

What can't be copied in a day is not a page. It's an engine that answers *what now?* from those
inputs.

## 3. The model

```
 declared rarely                 the moment                    one answer
 ───────────────                 ──────────                    ──────────
 steps (tier, order rules) ─┐
 anchors (calendar/manual) ─┼──▶ whatNow(now, state, …) ──▶  next 1–3 steps
 intentions (weekly)       ─┘         ▲                       the one time that matters
                                      │                       free time, as free time
                    clock + optional energy tap               shortfall → user chooses
                                                              offers, when there's room
```

### 3.1 Steps

`src/lib/now/types.ts` → `Step`

- **tier**: `keystone` (the thing that unlocks the day, e.g. shower), `essential`, `optional`.
- **after**: order rules ("skincare after shower"). Steps without rules **float**: the chain has a
  basic order, but anything not constrained can be flipped. The engine only shows steps whose
  constraints are met.
- **anchorId**: set only for steps tied to one anchor (the exit gate). Personal steps belong to the
  day's **activation chain**, which happens once, before whatever comes first.

### 3.2 Anchors

Hard, external, timed, and as many per day as needed: travel minutes plus acceptable lateness
(`maxLateMinutes`). A **soft anchor** is an intention the user picked for today (§3.4). The
engine treats it like an anchor so the chain has something to point at.

### 3.3 Intentions (weekly anchors)

What the user would like their time to hold: a project, a book, an instrument, a film, the park,
the laundry. A few light properties, asked once a week:

- size (15 min / 30 / 1 h / 2 h+)
- effort (easy / some / a lot)
- home or out
- best time of day (optional)
- times per week

### 3.4 The engine

`src/lib/now/engine.ts` → `whatNow(input): NowResult`. Pure and synchronous, with no I/O.

| Phase | When | Returns |
|---|---|---|
| `toward-anchor` | an anchor is ahead | next steps; anchor with `startBy` / `leaveBy` / `latestLeave`; `slackMinutes`; `shortfall` if the chain can't fit; offers if the gap has room |
| `at-anchor` | inside an anchor | nothing to do; the anchors after it |
| `open` | nothing ahead | the activation chain (if any), whether the keystone is waiting, offers sized to the rest of the day |

**Rules:**

- **Free time is never filled.** `slackMinutes` is reported, and once the chain is
  out of the way the UI says "Free for 2 h 29 min".
- **Getting ready comes first.** While the chain is open (`startWith`), the UI leads with its first
  step instead of the free time, and nothing else is suggested for
  the first three hours after waking. Steps marked "if there's time",
  rest days and the hours before waking don't hold anything up.
- **Shortfall is a choice.** `suggestedDrops` lists only optional steps, largest first, until the
  gap is covered. Essentials are listed as `locked`. The keystone is never suggested. Nothing is
  removed without a tick.
- **Offers are filtered by state.** Foggy or low → easy only. A lot → easy and ≤30 min. Avoiding →
  not "a lot", small preferred. Ready or no tap → anything. Offers are ranked by how much of the
  week's intent is left and fit with time of day, and two different kinds beat two of the same.
  Offers need ≥15 min of room, with a 10-minute margin before the chain has to start.
- **Choosing an offer on an open day** creates a soft anchor (`anchorFromIntention`), so the
  activation chain now has a start-by time. That's the anchorless-day answer: the app doesn't say
  "follow the chain", it helps you pick a reason and the chain follows.

### 3.5 Adapter

`src/lib/now/from-time-blocks.ts` → `inputFromTimeBlocks(blocks, { keystone })`

Converts persisted `time_blocks` into engine input without touching plan generation:

- anchor blocks → `Anchor`, with travel and lateness taken from `timing_signals`
- chain-step blocks → personal steps, **deduplicated by name across chains**, and done if any copy
  is done
- exit-gate blocks → steps tied to their anchor, ordered after the activation chain
- travel / buffer / meal / recovery → not steps (travel becomes the anchor's travel time)
- keystone ← `user_preferences.keystone_activity` (matched by name), now returned by
  `GET /api/daily-plan/mirror`

### 3.6 Storage

`src/lib/now/local-store.ts`: **device-local only.**

- `traverse.intentions`: the week's intentions and how many were done this week. Counts reset on
  Monday.
- `traverse.today`: today's energy tap and chosen intention, discarded at midnight.

Nothing here is sent to the server. Cross-device sync, if people ask for it, should be opt-in
(a `user_intentions` table with RLS).

## 4. Today page

`src/components/today/TodayPageContent.tsx` plus `NowView.tsx`, built on the existing tv/
primitives and paper-and-ink tokens. Top to bottom:

1. **Energy tap** (optional, forgotten tomorrow)
2. **Now card**: label (`next · Lecture · 16:34`), one display line ("Start with Shower." / "Free for 2 h 29 min." /
   "Leave by 12:49." / "Nothing fixed today."), one sentence, and the next 1–3 steps with done/skip
3. **Later**: other anchors, one line each
4. **Offers** ("room for something?"), or today's pick with *did it* / *not today*
5. **This week**: the intentions editor, collapsed
6. Actions: *What can I skip?* · *Declare a state* · *Recalculate from now*
7. **Whole day**: the old timeline, collapsed, without buffer and recovery rows

The skip chooser replaces both the reality check and auto-triage.

**Preview without Supabase:** `npm run dev`, then `/dev/now?s=free|short|two|open|at`.
Screenshots are in `docs/screens/`.

## 5. What was removed (and why)

This finishes the Migration Guide's Phase 4/8. The old routes already redirected, so their pages
and components were dead. Removed:

- old MirrorUI and ChainView, the dashboard, the habits UI, old auth forms, `*.legacy.astro`
- stripe and subscription endpoints, token balance
- telemetry and monitoring beyond felt-helpful
- the absence "welcome back" banner
- 30 npm packages nothing imported

**No database changes.**

## 6. Open decisions (yours, not the code's)

1. **Habits (dropped).** traverse is not a tracker. The habits API, Loop import, and the D-1 daily
   context that fed chain generation are gone (one less DB round trip per plan). Settings links to
   Loop Habit Tracker for anyone who wants one.
2. **Habit + token tables.** `supabase/migrations/20261220000000_drop_habits_and_tokens.sql` drops
   them and turns the signup token initialiser into a no-op. Irreversible: export first if you
   want your habit history.
3. **Your chain (done).** Plan → "your chain" edits one routine: steps, minutes, tier (keystone /
   needed / if time), order, and "after the step above" links. It is stored in
   `user_preferences.preferences.chain_routine` via `GET/PUT /api/chain-routine`
   (`src/lib/chains/routine.ts` validates it). The chain generator uses it instead of each anchor
   type's personal steps (each anchor keeps its exit gate) and writes `step_tier` / `step_after` into
   block metadata, which `inputFromTimeBlocks` honours. On days with no plan, Today runs the routine
   directly, with ticks kept on the device. Changes take effect from the next plan generation.
4. **Plan builder slimmed (done).** `plan-builder.ts` (2,046 lines → ~140) now does anchors +
   chains only: no tail plan (focus block, dinner, evening routine, transitions), meal placement,
   wake ramp or exit-time rows. Pure parts live in `plan-blocks.ts`. Recalculate carries done /
   skipped over by step, not by start time (`carryOverStatus`), since every time moves.
   Removed with it: `wake-ramp.ts`, `location-state.ts`, `exit-time-calculator.ts`.

## 7. Definition of done

The engine is correct when its answers feel right for real days. Those days are the tests in
`src/test/unit/now/what-now.test.ts`:

- the 9am class
- the 2pm class when up at 9
- flexible order
- running late (with and without a lateness window)
- two anchors in a day
- spring break with nothing on, in each energy state
- choosing an intention on an open day

When a real day feels wrong, add it as a test first, then change the engine.
