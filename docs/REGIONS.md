# Adding a country

traverse only needs one thing to know about a country: where to send
someone when it's more than a hard day. Everything else works anywhere.

Each country is one file in `src/lib/regions/`. Anywhere without a file gets
[Find A Helpline](https://findahelpline.com) and "call your local emergency
number", never a guessed number.

## Steps

1. Copy `src/lib/regions/ie.ts` to `src/lib/regions/<code>.ts`, where
   `<code>` is the ISO 3166-1 alpha-2 code in lower case (`nz`, `de`).
2. Fill it in:
   - `timeZones`: the IANA zones that mean this country. The device guesses
     from its own zone; people can change it in Settings.
   - `emergency`: one sentence and a `tel:` link.
   - `urgent`: free crisis lines, most useful first. Plain words: who it's
     for, cost, hours. Text options are welcome: talking can be too much.
   - `therapy` and `info`: optional. Free, public, no sign-up walls.
   - `checked`: the official page you checked each number against, and the
     month. Pull requests without this can't be merged.
3. Add it to `REGIONS` in `src/lib/regions/index.ts`.
4. `npm test`. `src/test/unit/regions.test.ts` checks that links are valid
   and that codes and time zones don't clash.

## Rules

- Official or long-established services only (government, national health
  service, recognised charities). No paid services, no apps, no referral
  links.
- If a service only works on some networks or in some languages, say so in
  `what`.
- Nothing about where someone is leaves their device. The public site reads
  the country the host already knows from the request, for that page only.

## Wording

The app's wording is English for now. If you'd like to translate traverse,
open an issue first so we can agree on how strings are organised before
anyone does a lot of work.
