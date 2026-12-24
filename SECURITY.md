# Security

traverse holds people's daily plans and, for some, calendars and meds
times. Please report anything that could expose them privately.

## How to report

Use GitHub's **private vulnerability reporting**: the "Security" tab, then
"Report a vulnerability". Please don't open a public issue.

Include what you found, how to reproduce it, and what someone could do with
it. You'll get a reply within a week. There's no bug bounty: this is an
unpaid project. You'll be credited in the release notes if you'd like.

## Scope

- The app and its API (`src/`), database rules (`supabase/migrations/`).
- Not in scope: the hosting providers themselves, rate limits being
  reachable with many addresses, or reports from automated scanners
  without a working example.

Supported version: the latest release only.
