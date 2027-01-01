# HTTP API

The API the traverse app uses, for people running or changing their own copy.
It isn't a stable public API: routes can change in any release, and changes
are in the [changelog](../CHANGELOG.md). The code is in `src/pages/api/`.

People use traverse through its pages, described in the
[README](../README.md#features). Settings for a copy you run yourself are
explained in [`.env.example`](../.env.example).

## The basics

- **Requests and answers** are JSON unless a route says otherwise.
- **Signing in** uses Supabase session cookies. Routes need a signed-in user
  unless marked _public_, and only ever return that user's data. A user id
  sent in a request is ignored.
- **Dates** are `YYYY-MM-DD`, the day on the user's device. Times are ISO
  8601, except a usual week's wall-clock `HH:MM`.
- **Errors** have an `error` field, and often `message` or `details`. They never
  carry internal error text: that goes to the server's log.

| Status | Meaning |
| --- | --- |
| 400 | Something in the request is missing or invalid |
| 401 | Not signed in |
| 404 | Nothing there, or it isn't yours |
| 429 | Too many requests. `Retry-After` says how many seconds to wait |
| 500 | Something broke on the server |

Limits per address are in `src/lib/net/rate-limit.ts`.

## The day

| Route | Takes | Returns |
| --- | --- | --- |
| `POST /api/daily-plan/generate` | `wakeTime`, `sleepTime`, `energyState` (`low`, `medium`, `high`); optional `date`, `manualAnchors`, `currentLocation` | `201 { plan }`. Replaces any plan for that day. A day with no anchors is fine |
| `GET /api/daily-plan/mirror?date=` | | The day for Today: `time_blocks`, `timing_signals`, `runway`, `keystone`, `plan_wake_time`, `plan_sleep_time` and more. `404` when nothing is planned |
| `POST /api/daily-plan/recalculate` | | `{ plan, recalculated_at }`, from the current time |
| `POST /api/daily-plan/state` | `state`; `selected_step_id` for `mid_chain` | `{ visible_blocks, hidden_blocks, filter_reason, triage_triggered, state_declaration }` |
| `POST /api/daily-plan/triage` | `mode` (`protect_keystone`, `skip_anchor`, `recalculate`), `anchor_id`; optional `date` | `{ time_blocks, recalc_triggered, mode, anchor_id }`. Nothing is saved |
| `GET /api/daily-plan/export.ics?date=` | | The day as an iCalendar file (`text/calendar`) |
| `PATCH /api/time-blocks/:id/complete` | `status` (`completed`, `skipped`); `skip_reason` when skipped | `{ updated_block, remaining_time }` |

## The chain and the usual week

| Route | Takes | Returns |
| --- | --- | --- |
| `GET /api/chain-routine` | | `{ routine, is_default, updated_at }` |
| `PUT /api/chain-routine` | `routine`: up to 30 steps, each with a `name` (up to 60 characters), `minutes` (0 to 240) and `tier` (`keystone`, `essential`, `optional`) | The saved routine. `409` before onboarding is finished |
| `GET /api/usual-week?date=` | | `{ anchors, changes, planned, kinds }` |
| `POST /api/usual-week` | `action`: `save` (with `anchor`), `stop` (with `id`), `day` (with `change`) or `kinds` (with `kinds`) | `{ anchor }`, `{ ok }` or `{ kinds }` |

## Calendars and travel

| Route | Takes | Returns |
| --- | --- | --- |
| `GET /api/calendar/sources` | | `{ sources }` |
| `POST /api/calendar/sources` | `name`, `type`; `url` for `ical` | `201 { source }` |
| `PUT /api/calendar/sources?id=` | The fields to change | `{ source }` |
| `DELETE /api/calendar/sources?id=` | | `{ success }`. Its events go too |
| `POST /api/calendar/sync?source_id=` | | `{ result }`, or `{ results, summary }` for every source when there's no `source_id` |
| `GET /api/calendar/events` | Optional `start_date`, `end_date`, `source_ids`, `event_types` (comma-separated) in the query | `{ events }` |
| `POST /api/calendar/events` | `title`, `start_time`, `end_time`, `source_id` | The new event |
| `PUT`, `DELETE /api/calendar/events?id=` | For `PUT`, the event's fields | The updated event, or a message |
| `POST /api/calendar/google/auth`, `.../outlook/auth` | `sourceId` | `{ authUrl }`. `503` when that sign-in isn't set up |
| `GET /api/calendar/google/callback`, `.../outlook/callback` | Called by the provider | A redirect back to Settings |
| `GET /api/location-travel-profiles` | | `{ profiles }` |
| `POST /api/location-travel-profiles` | `label`, `travel_minutes` (0 to 480); optional `departure_slots`, `strict_by_default`, `active` | `201 { profile }` |
| `PATCH`, `DELETE /api/location-travel-profiles/:id` | For `PATCH`, the fields to change | The profile, or `{ success }` |

## Account and settings

| Route | Takes | Returns |
| --- | --- | --- |
| `GET /api/auth/config` _public_ | | The Supabase `url` and public `key` |
| `POST /api/auth/session` _public_ | `access_token`, `refresh_token`, `user` from Supabase | Sets the session cookies |
| `DELETE /api/auth/session`, `POST /api/auth/logout` | | `{ success }`. Signs out this device only |
| `GET /api/auth/preferences` | | `{ success, data }` |
| `PUT /api/auth/preferences` | Preferences to change, such as `theme`, `rhythm`, `meds`. Unknown ones are ignored | `{ success, data }` |
| `DELETE /api/auth/preferences` | | Preferences back to their defaults |
| `POST /api/user/complete-onboarding` | The onboarding answers, as JSON or a form | `{ success }`, or a redirect to Today for a form |
| `POST /api/account/delete` | `{ "confirm": "delete" }` | `{ success }`. The account and its data are gone for good |

## Feedback

| Route | Takes | Returns |
| --- | --- | --- |
| `POST /api/feedback` _public_ | `message` (up to 2000 characters); optional `kind` (`idea`, `problem`, `kind_words`, `other`), `page`, `contact` | `{ ok }` |
| `POST /api/analytics/felt-helpful` | `response` (`yes`, `somewhat`, `not_really`), `date` | Saved with the user's own preferences |
