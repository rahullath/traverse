<h1 align="center">traverse</h1>

<p align="center">
  <strong>A free app for days when starting is hard.</strong><br>
  What now? One step at a time.
</p>

<p align="center">
  <a href="https://traverse.weltschmerz.app"><strong>Use it free</strong></a> ·
  <a href="https://traverse.weltschmerz.app/clinical">The research behind it</a> ·
  <a href="https://traverse.weltschmerz.app/compare">How it compares</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: AGPL-3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-1f1a14"></a>
  <img alt="Free, no ads" src="https://img.shields.io/badge/free-no%20ads-1f1a14">
  <img alt="No tracking" src="https://img.shields.io/badge/no-tracking-1f1a14">
  <img alt="No streaks" src="https://img.shields.io/badge/no-streaks-1f1a14">
  <a href="https://github.com/rahullath/traverse/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/rahullath/traverse/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.bestpractices.dev/projects/19147"><img alt="OpenSSF Best Practices" src="https://www.bestpractices.dev/projects/19147/badge"></a>
</p>

<p align="center">
  <img src="docs/screenshots/landing.png" alt="traverse landing page: Not productivity. Getting through the day." width="820">
</p>

traverse is a free, open-source web app for people who know what they need
to do but can't start it: **depression, burnout, autism, ADHD**, or plain
overwhelm. It helps with **task initiation, time blindness, morning
routines and leaving the house on time**. You tell it what's fixed today
(a lecture, a shift, an appointment). It works back from there and shows one
thing: **the next step, and the one time that matters.**

It is not a productivity app, a habit tracker or a to-do list. There are no
streaks, scores, badges, ads or analytics, and it never says "late",
"missed" or "should".

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/today-next-step.png" alt="Today screen: start by 08:25 for a 09:15 seminar, with the next steps of the morning routine" width="260"><br><sub><b>Today.</b> The next step and when to start.</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/cant-get-going.png" alt="Can't get going: sit up, both feet on the floor. Body-first steps for task paralysis" width="260"><br><sub><b>Can't get going?</b> Body first, for task paralysis.</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/plan-anchors.png" alt="Plan screen: tomorrow's fixed anchors, a seminar at 09:15 and the dentist at 15:30, with how late is fine" width="260"><br><sub><b>Plan.</b> What's fixed, and how late is fine.</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/your-chain.png" alt="Your chain: the morning routine steps, a keystone, and small versions like a quick wash instead of a shower" width="260"><br><sub><b>Your chain.</b> Your routine, with small versions for hard days.</sub></td>
    <td align="center"><img src="docs/screenshots/open-day.png" alt="An open day with nothing fixed: traverse asks whether getting ready is already done instead of listing it" width="260"><br><sub><b>Open days.</b> Nothing fixed? Free time stays free.</sub></td>
    <td align="center"><img src="docs/screenshots/help-lines.png" alt="Help lines for the user's country: NHS 111, Samaritans, Shout and NHS Talking Therapies" width="260"><br><sub><b>Real help.</b> Crisis lines for your country.</sub></td>
  </tr>
</table>

## Features

- **Works back from what's fixed.** Add the day's anchors: classes, shifts,
  appointments, calls. traverse tells you when to start getting ready and
  when to leave, including travel time.
- **One next step.** Today shows what to do now, not a list of everything.
- **Your own morning routine.** Build your chain from suggestions in about a
  minute. Mark the keystone, the step that makes the rest happen.
- **Short on time? Small versions first.** A quick wash instead of a
  shower, before anything gets dropped. You decide.
- **"Can't get going?"** Body-first steps for executive dysfunction and task
  paralysis: sit up, some water, another room.
- **Free time stays free.** No filling the day with blocks. When there's
  room, one gentle suggestion: eat, step outside, a walk in the park, a film,
  a friend.
- **Tonight.** A suggested bedtime from your own rhythm, never "you're late".
- **Meds at your own times**, in your own words. No counting.
- **Calendars and weather, optional.** Subscribe to a calendar; turn on a
  one-line weather note for when you leave. Location stays on your device.
- **Help lines for your country.** UK, Ireland, US, Canada, Australia and
  India built in, a directory everywhere else.
- **Calm by design.** Paper-and-ink look, an evening lamp theme, big tap
  targets, no notifications nagging you.

## Who it's for

- Anyone with **depression or burnout** for whom getting out of bed and out
  of the door is the whole battle.
- Autistic people who find transitions and unplanned days hard.
- Adults and students with **ADHD** who struggle to start, switch tasks or
  judge time.
- Anyone who's tried planners, timers and habit trackers and felt worse.

## Privacy

- Free, with no ads, no analytics and no trackers.
- Your plans and chain are stored only so they're there when you sign in
  again. Export or delete everything from Settings, any time.
- Location (for daylight and weather), meds taken and day-to-day taps stay
  on your device.
- The site refuses AI training crawlers and reserves text and data mining.

## Use it

Free at **[traverse.weltschmerz.app](https://traverse.weltschmerz.app)**, on any
phone or computer. Add it to your home screen to use it like an app. Not
sure yet? Read [the reasoning](https://traverse.weltschmerz.app/clinical) or
[why there are no streaks](https://traverse.weltschmerz.app/no-streaks).

## FAQ

**Is traverse a habit tracker?** No. There's nothing to keep up and nothing
is scored. If you want a tracker, Settings points you to a good free one.

**Is it a medical device or treatment?** No. It's a scaffold for getting
started, built on research about executive function, routines and sleep.
It's not a crisis service; it lists real ones for your country.

**Does it cost anything?** No. It's funded by donations and given freely.

**Does it work offline?** Today keeps your day on the device, so it opens
straight away and taps are retried when you're back online.

**Can I use it without a diagnosis?** Of course. If starting is hard, it's
for you.

## Run it yourself

You need Node 22 and a free [Supabase](https://supabase.com) project.

```bash
git clone https://github.com/rahullath/traverse.git
```

```bash
cd traverse && npm ci && cp .env.example .env
```

Fill in `.env` (every variable is explained there), apply the migrations in
`supabase/migrations/`, then:

```bash
npm run dev
```

Built with Astro, React, TypeScript and Supabase. `npm test` runs the tests.
[`AGENTS.md`](AGENTS.md) and [`docs/ARCHITECTURE_V3.md`](docs/ARCHITECTURE_V3.md)
explain how it fits together, and [`docs/API.md`](docs/API.md) describes the
HTTP API.

## Contributing

Bug reports, ideas and help lines for your country are all welcome. Start
with [CONTRIBUTING.md](CONTRIBUTING.md). Adding a country takes one small
file: [docs/REGIONS.md](docs/REGIONS.md).

Prefer not to use GitHub? [Send feedback](https://traverse.weltschmerz.app/feedback)
without an account. Know someone who'd get it?
[Share traverse](https://traverse.weltschmerz.app/share).

How traverse handles accessibility, and the gaps we know about: [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Licence

The code is under the [GNU AGPL-3.0](LICENSE). You can use, study, change
and share it. If you run a changed version for other people, including as a
website, you must share your changes under the same licence.

The name "traverse", the logo and the site's writing aren't covered by the
code licence: see [TRADEMARKS.md](TRADEMARKS.md). The site's content is not
available for AI training.
