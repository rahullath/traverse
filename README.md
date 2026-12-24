# traverse

**What now? One step at a time.**

traverse is a free app for days when getting started is the hard part. It
tells you the next step and when to leave, and nothing else. It's built for
people with ADHD, depression, autism or burnout, where the problem isn't
knowing what to do but starting it.

No streaks, no scores, no ads, no tracking.

<img src="public/og.png" alt="traverse: What now? One step at a time." width="720">

## How it works

- **Anchors** are things that happen whether you're ready or not: a
  lecture, a shift, the GP, a call. Add the day's in Plan.
- **Your chain** is the few steps between bed and the door, in your order.
  The keystone is the one that makes the rest happen.
- **Today** works back from the anchor and shows only what to do now, and
  the one time that matters. Short on time, it offers small versions of
  steps before dropping anything. Free time stays free.
- **Can't get going?** starts with your body, before anything else.

Why it works this way, with the research: [the reasoning](https://dysfunction.vercel.app/clinical).

## Use it

It's free at **[dysfunction.vercel.app](https://dysfunction.vercel.app)**.
Nothing to install; add it to your home screen if you like.

## Principles

- Help with starting, not accountability. Never "late", "missed" or "should".
- Nothing is recorded that you didn't choose to save. Location, weather and
  meds stay on your device.
- One person's effort, given freely. Please don't turn it into a data
  product (see [licence](#licence)).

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

`npm test` runs the tests. `AGENTS.md` and `docs/ARCHITECTURE_V3.md` explain
how it fits together.

## Contributing

Bug reports, ideas and help lines for your country are all welcome. Start
with [CONTRIBUTING.md](CONTRIBUTING.md). Adding a country takes one small
file: [docs/REGIONS.md](docs/REGIONS.md).

Prefer not to use GitHub? [Send feedback](https://dysfunction.vercel.app/feedback)
without an account.

## Licence

The code is under the [GNU AGPL-3.0](LICENSE). You can use, study, change
and share it. If you run a changed version for other people, including as a
website, you must share your changes under the same licence.

The name "traverse", the logo and the site's writing are not covered by
the code licence: see [TRADEMARKS.md](TRADEMARKS.md). The site's content is
not available for AI training.

traverse isn't a medical device or a crisis service. If it's more than a
hard day, the app lists real help for your country.
