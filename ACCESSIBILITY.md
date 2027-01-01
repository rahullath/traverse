# Accessibility

traverse is for days when starting anything is hard, so it has to be easy to use on those days too. We aim for [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. We're not claiming full conformance: nobody has audited traverse independently, and the gaps we know about are listed below.

## What traverse does

**Easier to think with**

- Today shows the next steps and the one time that matters, and keeps the rest folded away.
- Plain, short words. No streaks, scores or guilt.
- Big steps can have a small version, and "Can't get going?" offers one small thing at a time.

**Easier to see**

- Two themes, Daylight and Lamp (a warm dark), in Settings.
- You can zoom in. Nothing blocks it.
- If your device asks for less motion, animations are switched off.

**Easier to use**

- Chain steps move with up and down buttons, so nothing needs dragging.
- Icon buttons such as × and the arrows have names that screen readers can read out.
- Keyboard focus is visible on the pages we checked, and a skip link jumps past the menu.

## What we've checked

On 1 January 2027 we checked 16 pages that don't need an account (the public pages, sign-in and password reset):

- **Automated scan** (axe-core, WCAG 2.0 to 2.2, levels A and AA): no problems found at phone size. One page was also scanned in Lamp.
- **Narrow screens:** nothing scrolls sideways at 320, 390 or 1280 px wide.
- **Links inside text** are underlined, so they don't rely on colour.
- **Skip link:** the first Tab stop on each page is "Skip to content", and it works.

Automated scans find only some problems. They can't tell whether something is easy to use.

## Known gaps

- **Today, Plan and Settings** haven't had these checks yet, in either theme, because they need an account.
- **No testing with a screen reader** (VoiceOver, TalkBack, NVDA) is on record yet.
- **English only.**

## Tell us what gets in your way

- [Send a message](https://traverse.weltschmerz.app/feedback). You don't need an account.
- In the app, tap the small "!" in the top corner.
- Or [open an issue on GitHub](https://github.com/rahullath/traverse/issues/new/choose).

It helps to say which screen you were on, your device and browser, and any assistive technology you use. "This was hard to use" is enough too.

## If you're changing the code

- Use real buttons, links and labels, and give icon-only buttons an `aria-label`.
- Check your change with the keyboard alone, in both themes, and at 320 px wide.
- Don't use colour as the only way to say something.
- Respect `prefers-reduced-motion`.
- If you fix a gap listed here, remove it from the list.
