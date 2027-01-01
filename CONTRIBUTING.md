# Contributing

Thank you for wanting to help. traverse is made by one person, so the aim is
a calm project: small changes, clear reasons, no rush.

## Before you start

- **Something broken?** Open a bug report. Screenshots and the time of day
  help: traverse behaves differently morning and evening.
- **An idea?** Open an issue before writing code, so we can agree it fits.
  Some things won't, however good: see "What traverse won't do".
- **Help lines for your country?** See [docs/REGIONS.md](docs/REGIONS.md).
  This is the most useful thing many people can add.
- **A security problem?** Don't open an issue. See [SECURITY.md](SECURITY.md).

## What traverse won't do

These are on purpose, and pull requests adding them will be closed kindly:

- Streaks, scores, points, badges, habit tracking or "productivity" stats.
- Analytics, trackers, ads, or anything that sends data to third parties.
- Guilt language: late, missed, failed, should, behind.
- Billing gates, trials or nudges to pay.
- Filling the day with focus blocks or schedules. Free time stays free.

## Making a change

1. Fork, then branch from `main`.
2. `npm ci`, then `npm run typecheck` and `npm test` before and after your
   change.
3. Keep it small. One change per pull request is easiest to review.
4. Write the way the app speaks: short, plain, kind. No em-dashes in copy.
5. Real-day scenarios in `src/test/unit/now/` define what "correct" means
   for the now engine. Add one if you change its behaviour.

## What a change needs to be merged

- **Tests.** New behaviour comes with a test in `src/test/`, and a bug fix
  with a test that fails without it. Copy and styling don't need one.
- **Types.** TypeScript runs in strict mode and `npm run typecheck` must
  pass with no errors. Fix the cause rather than silencing it.
- **CI passes.** Every pull request runs the type check, the tests, a
  production build and CodeQL.
- **Code style.** Match the file you're in. [`AGENTS.md`](AGENTS.md) explains
  the structure and the security rules: every protected API route checks who
  is signed in, and every query on someone's data is limited to that person.

## Commit messages

Releases and the changelog are written from commit messages, so use
[Conventional Commits](https://www.conventionalcommits.org/):

- `fix: today shows the leave time in the evening`
- `feat: help lines for New Zealand`
- `docs:`, `test:`, `chore:`, `refactor:` for everything else.

Please don't add co-author lines for tools, or anything you wouldn't want
in a public record forever. Never commit `.env` files, keys or personal
data. Pull requests are squashed, so your branch history doesn't need to be
tidy.

## Licence of contributions

By contributing, you agree your work is released under the project's
[AGPL-3.0](LICENSE) licence, the same as everything else here.

## Releases

Merging to `main` keeps a release pull request up to date. When it's
merged, a GitHub release and a tag are created with the changelog.
