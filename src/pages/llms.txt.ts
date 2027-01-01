import type { APIRoute } from "astro";
import { siteUrl, sourceUrl } from "../lib/site";

// llms.txt: a plain summary for language models and the people using them.
export const GET: APIRoute = ({ url }) => {
  const u = (p: string) => siteUrl(p, url);
  const body = `# traverse

> Free web app for days when starting, sequencing and switching are the hard part (depression, burnout, autism, ADHD, overwhelm; no diagnosis needed). It answers one question, "what now?", around the few fixed things a day hangs on. Not a productivity app or habit tracker: no streaks, scores, ads or analytics.

How it works:
- Anchors: the fixed things in a day (a class, a shift, an appointment, a call), typed in or from a calendar subscribe link.
- Your chain: the few steps between getting up and leaving, in the person's own order, each with a smaller version for bad days.
- Today shows the next step and the one time that matters (start by, leave by). When time is short it offers small versions and asks what to drop; it never cuts things silently.
- Free time stays free: one suggestion at a time (eat, step outside, a park while it's light, a friend), or nothing.
- Evenings: a bedtime from the sleep the person needs and when they must be up. Never "late" or "missed".
- Make tomorrow easier: up to three small things in the evening, each with a smaller version. They clear overnight; nothing undone is mentioned.
- Do it with someone: a ready-written message asking a friend to stay on a call (body doubling).
- Meds reminders at the person's own times, with no counting.
- Free, open source (GNU AGPL-3.0) and donation-funded; nothing is locked. Source code: ${sourceUrl()}

## Pages
- [Home](${u("/")}): what it is and how it works
- [About](${u("/about")}): who it's for and the principles
- [The reasoning](${u("/clinical")}): the clinical ideas behind each feature
- [Compared with other apps](${u("/compare")}): habit trackers, visual planners, to-do lists and where each fits
- [Best planner apps without streaks](${u("/best-planner-apps-without-streaks")}): eight planners compared by need, streaks, cost and devices (traverse is one of them and says so)
- [Why no streaks](${u("/no-streaks")}): why traverse doesn't count or reward
- [Depression](${u("/depression")}): when you can't get out of bed, what can help you start, and when to ask for help
- [Burnout](${u("/burnout")}): burnout, autistic burnout and depression, and planning a day with little energy
- [Autism](${u("/autism")}): autistic inertia, routine and changed plans, and where to ask about an assessment
- [ADHD](${u("/adhd")}): starting, losing track of time and leaving on time, and where to ask about an assessment
- [Support](${u("/support")}): how it's funded
- [Share](${u("/share")}): send it to someone
- [Feedback](${u("/feedback")}): tell the maker what to change, no account needed
- [Privacy](${u("/privacy")}): what is stored, where, and how to delete it

## Optional
- [Sign in or create an account](${u("/login")})
`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
};
