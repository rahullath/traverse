import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import TodayPage from "@/components/today/TodayPageContent";

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Today's mirror request (Today also asks for tomorrow's in the evening). */
const isTodayMirror = (url: string) => url === `/api/daily-plan/mirror?date=${key(new Date())}`;

describe("TodayPage error boundary", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders the fallback instead of a blank page when rendering throws", async () => {
    // Malformed payload: a null block makes the render throw.
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ show_state_prompt: false, triage_state: {}, runway: null, time_blocks: [null] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        ),
      ),
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText(/Today hit an error/i)).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
    spy.mockRestore();
  });

  it("shows a load error, not a broken page, when time_blocks is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ show_state_prompt: false }), { status: 200 }))),
    );
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText(/couldn't load your plan/i)).toBeTruthy();
  });
});

describe("TodayPage actions", () => {
  const inMin = (m: number) => new Date(Date.now() + m * 60000).toISOString();
  const step = (id: string, name: string, start: number, end: number, required: boolean) => ({
    id, planId: "p1", activityName: name, activityType: "task", isFixed: true, sequenceOrder: 0,
    status: "pending", startTime: inMin(start), endTime: inMin(end),
    metadata: { role: { type: "chain-step", required, chain_id: "c1" }, anchor_id: "act-anchor" },
  });
  const anchorAt = (start: number) => ({
    id: "blk-anchor", planId: "p1", activityName: "Lecture", activityType: "commitment", isFixed: true,
    sequenceOrder: 9, status: "pending", startTime: inMin(start), endTime: inMin(start + 60),
    activityId: "act-anchor",
    metadata: { role: { type: "anchor", required: true, chain_id: "c1" }, anchor_id: "act-anchor" },
  });
  // 20 + 20 + 10 = 50 min of prep before an anchor 30 min away → 20 min short.
  const mirrorFor = (anchorStart: number) => ({
    keystone: "shower",
    show_state_prompt: false,
    time_blocks: [
      step("s1", "Shower", 0, 20, false),
      step("s2", "Breakfast", 20, 40, false),
      step("s3", "Pack bag", 40, 50, true),
      anchorAt(anchorStart),
    ],
    timing_signals: [],
    runway: null,
    triage_state: { active: false, anchor: null, keystone_activity: null, options: [] },
  });

  let calls: { url: string; body: any }[];
  let mirror: ReturnType<typeof mirrorFor>;
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
  beforeEach(() => {
    calls = [];
    mirror = mirrorFor(30);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ url, body });
        const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
        if (isTodayMirror(url)) return ok(mirror);
        return ok({});
      }),
    );
  });

  it("\"I'm ready, just need to leave\" ticks the chain, not the check at the door", async () => {
    mirror = mirrorFor(240);
    render(<TodayPage voice="plain" />);
    expect(screen.queryByText("Declare a state")).toBeNull();
    fireEvent.click(await screen.findByText("I’m ready, just need to leave"));
    await waitFor(() => expect(calls.filter((c) => c.url.includes("/complete")).length).toBeGreaterThan(0));
  });

  it("chain finished, anchor later: says the chain is done, not \"start the chain\"", async () => {
    mirror = mirrorFor(240);
    mirror.time_blocks = mirror.time_blocks.map((b) => (b.id === "blk-anchor" ? b : { ...b, status: "completed" }));
    render(<TodayPage voice="plain" />);
    const card = within(await screen.findByRole("region", { name: "what now" }));
    expect(card.getByText(/Chain done\./)).toBeTruthy();
    expect(card.queryByText(/Start the chain/)).toBeNull();
    expect(card.getByText(/Until then the time is yours/)).toBeTruthy();
  });

  it("leads with the first step, not the free time, when the anchor is far off", async () => {
    mirror = mirrorFor(240);
    render(<TodayPage voice="plain" />);
    const card = await screen.findByRole("region", { name: "what now" });
    await waitFor(() => expect(card.querySelector("h1")!.textContent).toMatch(/^(Start with|Next:) /));
    expect(card.textContent).toMatch(/Once you’re ready, you’re free until/);
    expect(card.textContent).toMatch(/Starting by \d\d:\d\d still works/);
    expect(card.querySelector("h1")!.textContent).not.toMatch(/Free/);
  });

  it("\"finishing something first\" holds to the time you pick, then to the step", async () => {
    mirror = mirrorFor(240);
    const { unmount } = render(<TodayPage voice="plain" />);
    const card = async () => screen.findByRole("region", { name: "what now" });
    fireEvent.click(await screen.findByText("finishing something first"));
    fireEvent.click(screen.getByText("20 min"));
    await waitFor(async () => expect((await card()).querySelector("h1")!.textContent).toMatch(/^Finish up by \d\d:\d\d\.$/));
    expect(screen.queryByText("finishing something first")).toBeNull();

    // The time has come: the step, once, with no offer to put it off again.
    const doc = JSON.parse(localStorage.getItem("traverse.today")!);
    doc.finish.by = new Date(Date.now() - 1000).toISOString();
    localStorage.setItem("traverse.today", JSON.stringify(doc));
    unmount();
    render(<TodayPage voice="plain" />);
    await waitFor(async () => expect((await card()).querySelector("h1")!.textContent).toMatch(/^Time for /));
    expect(screen.queryByText("finishing something first")).toBeNull();
    expect((await card()).textContent).not.toMatch(/late|missed|should/i);
  });

  it("when short, asks what to skip and only skips what the user ticks", async () => {
    render(<TodayPage voice="plain" />);
    fireEvent.click(await screen.findByText("Choose what to skip →"));
    expect(screen.getByText("What’s okay to skip today?")).toBeTruthy();
    // Breakfast is the optional step that covers the gap: pre-ticked, nothing else.
    const breakfast = screen.getByRole("button", { name: /Breakfast/ });
    expect(breakfast.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Pack bag/ }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: /Shower/ }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByText("Skip this"));
    await waitFor(() => expect(calls.filter((c) => c.url.includes("/complete")).length).toBe(1));
    const skipped = calls.filter((c) => c.url.includes("/complete"));
    expect(skipped[0].url).toBe("/api/time-blocks/s2/complete");
    expect(skipped[0].body.status).toBe("skipped");
  });

  describe("on my way", () => {
    const withTravel = (start: number, travel: number) => {
      mirror = mirrorFor(start);
      (mirror.time_blocks[3].metadata as any).timing_signals = { travel_duration_minutes: travel };
    };
    const h1 = async () => (await screen.findByRole("region", { name: "what now" })).querySelector("h1")!.textContent;

    it("running late: one button says you left, and the screen goes quiet", async () => {
      withTravel(19, 30);
      mirror.time_blocks.slice(0, 3).forEach((b) => { b.status = "completed"; });
      const { unmount } = render(<TodayPage voice="plain" />);
      const before = (await screen.findByRole("group", { name: "going late" })).textContent!.match(/\d\d:\d\d/)![0];
      fireEvent.click(screen.getByText("On my way"));
      expect(await h1()).toBe("On your way.");
      // The same arrival time as before the tap (a minute may tick over in between).
      const after = screen.getByText(/You’ll get there around/).textContent!.match(/\d\d:\d\d/)![0];
      const min = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
      expect((min(after) - min(before) + 1440) % 1440).toBeLessThanOrEqual(1);
      expect(screen.getByText("a message you can send")).toBeTruthy();
      for (const gone of [/Shrink or skip/, /Not going today/, /this week/, /Can’t get going/, /What can I skip/]) expect(screen.queryByText(gone)).toBeNull();

      // Still on the way after a reload; and a wrong tap can be undone.
      unmount();
      render(<TodayPage voice="plain" />);
      await waitFor(async () => expect(await h1()).toBe("On your way."));
      fireEvent.click(screen.getByText("not left yet"));
      expect(await screen.findByText("On my way")).toBeTruthy();
      expect(calls.filter((c) => c.url.includes("/complete"))).toHaveLength(0);
    });

    it("nothing left to cut: doesn't offer to cut it, and the time agrees with the minutes", async () => {
      withTravel(19, 30);
      mirror.time_blocks.slice(0, 3).forEach((b) => { b.status = "completed"; });
      render(<TodayPage voice="plain" />);
      const note = await screen.findByRole("group", { name: "going late" });
      expect(screen.queryByText(/Shrink or skip/)).toBeNull();
      const [, hh, mm, late] = note.textContent!.match(/around (\d\d):(\d\d), (\d+) min in/)!;
      const start = new Date(mirror.time_blocks[3].startTime);
      const shown = Number(hh) * 60 + Number(mm) - (start.getHours() * 60 + start.getMinutes());
      expect(Math.abs(((shown + 1440) % 1440) - Number(late))).toBeLessThanOrEqual(1);
    });

    it("\"go as I am\" from choosing what to skip does the same", async () => {
      withTravel(45, 20);
      render(<TodayPage voice="plain" />);
      fireEvent.click(await screen.findByText(/(Choose what to|Shrink or) skip/));
      fireEvent.click(screen.getByText("Go as I am"));
      expect(await h1()).toBe("On your way.");
    });
  });

  it("'not going today' sends the anchor's activityId to triage", async () => {
    render(<TodayPage voice="plain" />);
    fireEvent.click(await screen.findByText("Choose what to skip →"));
    fireEvent.click(screen.getByText("Not going today"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/daily-plan/triage")).toBe(true));
    expect(calls.find((c) => c.url === "/api/daily-plan/triage")!.body).toMatchObject({ mode: "skip_anchor", anchor_id: "act-anchor", date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });
});

describe("TodayPage — fresh data", () => {
  const inMin = (m: number) => new Date(Date.now() + m * 60000).toISOString();
  const block = (id: string, name: string, start: number, status = "pending") => ({
    id, planId: "p1", activityName: name, activityType: "task", isFixed: true, sequenceOrder: 0,
    status, startTime: inMin(start), endTime: inMin(start + 15),
    metadata: { role: { type: "chain-step", required: true, chain_id: "c1" }, anchor_id: "a" },
  });
  const anchor = {
    id: "blk-a", planId: "p1", activityName: "Lecture", activityType: "commitment", isFixed: true,
    sequenceOrder: 9, status: "pending", startTime: inMin(60), endTime: inMin(120), activityId: "a",
    metadata: { role: { type: "anchor", required: true, chain_id: "c1" }, anchor_id: "a" },
  };
  const mirrorWith = (showerStatus: string) => ({
    show_state_prompt: false,
    time_blocks: [block("s1", "Shower", 0, showerStatus), block("s2", "Pack bag", 15), anchor],
    timing_signals: [], runway: null,
    triage_state: { active: false, anchor: null, keystone_activity: null, options: [] },
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a reload that lands mid-save doesn't bring a done step back, and coming back to the tab refetches", async () => {
    let serverStatus = "pending";
    let finishSave: () => void = () => {};
    const mirrorCalls: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (isTodayMirror(url)) {
        mirrorCalls.push(init ?? {});
        return Promise.resolve(new Response(JSON.stringify(mirrorWith(serverStatus)), { status: 200 }));
      }
      if (url.includes("/complete")) {
        return new Promise<Response>((resolve) => {
          finishSave = () => { serverStatus = "completed"; resolve(new Response("{}", { status: 200 })); };
        });
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    }));

    render(<TodayPage voice="plain" />);
    // The Now card; the whole-day list also names every step.
    const nowCard = () => within(screen.getByRole("region", { name: "what now" }));
    expect(await screen.findByRole("region", { name: "what now" })).toBeTruthy();
    expect(nowCard().getByText("Shower")).toBeTruthy();
    fireEvent.click(nowCard().getAllByText("done")[0]);
    await waitFor(() => expect(nowCard().queryByText("Shower")).toBeNull());

    // Phone unlocked while the save is still on its way: the server still says pending.
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(mirrorCalls.length).toBe(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(nowCard().queryByText("Shower")).toBeNull();

    finishSave();
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(mirrorCalls.length).toBe(3));
    expect(nowCard().queryByText("Shower")).toBeNull();
    expect(mirrorCalls.every((i) => i.cache === "no-store")).toBe(true);
  });
});

describe("TodayPage — open day", () => {
  beforeEach(() => {
    // Offers depend on how much day is left: pin the clock to early afternoon.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 2, 10, 13, 0));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

  const seedIntentions = (items: unknown[]) => {
    const monday = new Date();
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const p = (n: number) => String(n).padStart(2, "0");
    localStorage.setItem(
      "traverse.intentions",
      JSON.stringify({ v: 1, week: `${monday.getFullYear()}-${p(monday.getMonth() + 1)}-${p(monday.getDate())}`, done: {}, items }),
    );
  };
  const tidy = { id: "tidy", title: "Tidy one surface", kind: "chore", minutes: 15, energy: "low", where: "home", timesPerWeek: 3, firstStep: "Clear the desk." };

  it("with no plan, offers one thing as its first step and remembers the pick for today", async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 10, 0));
    seedIntentions([tidy]);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText("Nothing fixed today.")).toBeTruthy();
    // Free time starts with the user's own read on their space and themselves.
    const check = within(await screen.findByRole("region", { name: "space and body" }));
    fireEvent.click(check.getByText("Feels fine"));
    fireEvent.click(check.getByText("Feel fresh"));
    expect(JSON.parse(localStorage.getItem("traverse.today")!).reset).toEqual({ space: "fine", body: "fresh" });
    const one = within(await screen.findByRole("region", { name: "one thing" }));
    expect(one.getByText("Tidy one surface")).toBeTruthy();
    expect(one.getByText("Clear the desk.")).toBeTruthy();
    // One at a time; the rest are behind "something else".
    fireEvent.click(one.getByText("Doing it"));
    expect(await screen.findByText("today · your pick")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("traverse.today")!).chosen.intentionId).toBe("tidy");
  });

  it("\"something else\" doesn't go round forever: it gets smaller, or leaves it for an hour", async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 13, 0));
    localStorage.setItem("traverse.today", JSON.stringify({ v: 1, date: "2026-03-10", reset: {} }));
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
    const { unmount } = render(<TodayPage voice="plain" />);
    const one = async () => within(await screen.findByRole("region", { name: "one thing" }));
    expect((await one()).getByText("Eat something")).toBeTruthy();
    for (let i = 0; i < 3; i++) fireEvent.click((await one()).getByText("Something else"));
    // The first thing again, as its smallest bit. No more browsing.
    expect((await one()).getByText(/A biscuit counts/)).toBeTruthy();
    expect(screen.queryByText("Something else")).toBeNull();

    // Doing the bit counts, and doesn't claim the whole thing was done.
    fireEvent.click((await one()).getByText("Just that bit"));
    fireEvent.click(await screen.findByText("did that bit"));
    expect(JSON.parse(localStorage.getItem("traverse.today")!).basics).toBeUndefined();
    expect(await screen.findByText(/Nothing to pick right now/)).toBeTruthy();

    // It stays quiet after a reload, and comes back when asked.
    unmount();
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText(/Nothing to pick right now/)).toBeTruthy();
    fireEvent.click(screen.getByText("show me one thing"));
    for (let i = 0; i < 3; i++) fireEvent.click((await one()).getByText("Something else"));
    fireEvent.click((await one()).getByText("Leave it for now"));
    expect(screen.queryByRole("region", { name: "one thing" })).toBeNull();
  });

  it("\"not for me\" hides a suggestion for good, and it can be brought back", async () => {
    localStorage.setItem("traverse.today", JSON.stringify({ v: 1, date: "2026-03-10", reset: {} }));
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
    const { unmount } = render(<TodayPage voice="plain" />);
    const one = async () => within(await screen.findByRole("region", { name: "one thing" }));
    expect((await one()).getByText("Eat something")).toBeTruthy();
    fireEvent.click((await one()).getByText("not for me"));
    expect((await one()).queryByText("Eat something")).toBeNull();

    unmount();
    render(<TodayPage voice="plain" />);
    expect((await one()).queryByText("Eat something")).toBeNull();
    fireEvent.click(screen.getByLabelText("bring back: Eat something"));
    expect((await one()).getByText("Eat something")).toBeTruthy();
  });

  it("leaving it while stuck goes back to Today, not round again", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
    localStorage.setItem("traverse.today", JSON.stringify({ v: 1, date: "2026-03-10", reset: {}, stuck: { at: new Date().toISOString(), step: 3 } }));
    render(<TodayPage voice="plain" />);
    for (let i = 0; i < 3; i++) fireEvent.click(await screen.findByText("Something else"));
    fireEvent.click(await screen.findByText("Leave it for now"));
    expect(await screen.findByText(/Nothing to pick right now/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("traverse.today")!).stuck).toBeUndefined();
  });

  const eveningFetch = (kinds: unknown, usualStatus = 200) => vi.fn((url: string) => {
    if (url.startsWith("/api/usual-week"))
      return Promise.resolve(new Response(JSON.stringify({ anchors: [], changes: [], kinds, planned: null }), { status: usualStatus }));
    if (url === "/api/chain-routine")
      return Promise.resolve(new Response(JSON.stringify({
        is_default: false, routine: [{ id: "water", name: "Drink water", minutes: 2, tier: "needed" }],
      }), { status: 200 }));
    return Promise.resolve(new Response("{}", { status: 404 }));
  });

  it("in the evening says how tomorrow starts, even with nothing fixed", async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 19, 15));
    vi.stubGlobal("fetch", eveningFetch(undefined));
    render(<TodayPage voice="plain" />);
    const card = await screen.findByRole("region", { name: "tomorrow" });
    await waitFor(() => expect(card.textContent).toMatch(/Nothing fixed\. When you’re up, start with Drink water/));
    expect(card.textContent).not.toMatch(/late|missed|should/i);
  });

  it("doesn't claim tomorrow is free when it couldn't check", async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 19, 15));
    vi.stubGlobal("fetch", eveningFetch(undefined, 500));
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText("Plan tomorrow")).toBeTruthy();
    await new Promise(r => setTimeout(r, 50));
    expect(screen.queryByRole("region", { name: "tomorrow" })).toBeNull();
  });

  it("chain done, nothing fixed: says so, and \"can't get going\" walks body-first to one thing", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url === "/api/chain-routine")
        return Promise.resolve(new Response(JSON.stringify({
          is_default: false,
          routine: [{ id: "shower", name: "Shower", minutes: 15, tier: "keystone" }],
        }), { status: 200 }));
      return Promise.resolve(new Response("{}", { status: 404 }));
    }));
    localStorage.setItem("traverse.today", JSON.stringify({ v: 1, date: "2026-03-10", done: ["routine:shower"] }));
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText("Chain done.")).toBeTruthy();
    expect(screen.queryByText(/Start the chain/)).toBeNull();

    fireEvent.click(screen.getByText("Can’t get going?"));
    expect(screen.getByText("Sit up. Both feet on the floor.")).toBeTruthy();
    expect(screen.getByText("If this is more than stuck")).toBeTruthy();
    expect(screen.queryByText("Chain done.")).toBeNull();
    fireEvent.click(screen.getByText("Done"));
    expect(screen.getByText("Stand up and get a glass of water.")).toBeTruthy();
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Done"));
    // Then one thing, and nothing else competing for attention.
    const one = within(screen.getByRole("region", { name: "one thing" }));
    expect(one.getByText(/now, one thing/)).toBeTruthy();
    expect(one.getByText("Eat something")).toBeTruthy(); // 13:00
    fireEvent.click(one.getByText("Doing it"));
    expect(screen.getByText(/Put the phone down/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("traverse.today")!).stuck).toBeUndefined();
  });

  it("before the wake time asks nothing; \"I'm up\" starts the day", async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 6, 0));
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url === "/api/chain-routine")
        return Promise.resolve(new Response(JSON.stringify({
          is_default: false,
          routine: [{ id: "shower", name: "Shower", minutes: 15, tier: "keystone" }],
        }), { status: 200 }));
      return Promise.resolve(new Response("{}", { status: 404 }));
    }));
    render(<TodayPage voice="plain" wakeDefault="07:30" sleepDefault="23:00" />);
    expect(await screen.findByText("Not up yet.")).toBeTruthy();
    expect(screen.queryByText("Shower")).toBeNull();
    fireEvent.click(screen.getByText("I’m up"));
    expect(await screen.findByText("Shower")).toBeTruthy();
    expect(screen.getByText(/up since/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("traverse.today")!).upAt).toBeTruthy();
  });

  it("in the evening shows tomorrow's plan, and ending the day stays ended", async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 19, 15));
    const t = (h: number, m = 0) => new Date(2026, 2, 11, h, m).toISOString();
    const tomorrowBlocks = [
      { id: "b1", planId: "p2", activityName: "Shower", activityType: "routine", isFixed: true, sequenceOrder: 1, status: "pending", startTime: t(7, 48), endTime: t(8, 3), metadata: { role: { type: "chain-step", required: true }, anchor_id: "teams", commitment_envelope: { envelope_id: "e", envelope_type: "prep" } } },
      { id: "b2", planId: "p2", activityName: "NHS Teams", activityType: "commitment", isFixed: true, sequenceOrder: 2, status: "pending", startTime: t(10), endTime: t(11), activityId: "teams", metadata: { role: { type: "anchor", required: true }, anchor_id: "teams", timing_signals: { travel_duration_minutes: 0 } } },
      { id: "b3", planId: "p2", activityName: "TLScontact", activityType: "commitment", isFixed: true, sequenceOrder: 3, status: "pending", startTime: t(12, 45), endTime: t(13, 45), activityId: "tls", metadata: { role: { type: "anchor", required: true }, anchor_id: "tls", timing_signals: { travel_duration_minutes: 30 } } },
    ];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url === "/api/daily-plan/mirror?date=2026-03-11")
        return Promise.resolve(new Response(JSON.stringify({ time_blocks: tomorrowBlocks, show_state_prompt: false, triage_state: {} }), { status: 200 }));
      return Promise.resolve(new Response("{}", { status: 404 }));
    }));
    const { unmount } = render(<TodayPage voice="plain" />);
    const card = within(await screen.findByRole("region", { name: "tomorrow" }));
    expect(card.getByText("07:48")).toBeTruthy();
    expect(card.getByText(/NHS Teams/).textContent).toMatch(/10:00 · no travel/);
    expect(card.getByText(/TLScontact/).textContent).toMatch(/12:45 · leave 12:15/);
    expect(screen.getByText("Change tomorrow")).toBeTruthy();

    fireEvent.click(screen.getByText("End the day in the app"));
    fireEvent.click(await screen.findByText("Yes, it helped."));
    expect(await screen.findByText("That’s the day.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "tomorrow" })).toBeTruthy();
    expect(screen.queryByText("End the day in the app")).toBeNull();

    // Opening Today again tonight: still closed, not asking again.
    unmount();
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText("That’s the day.")).toBeTruthy();
    fireEvent.click(screen.getByText("open today again"));
    expect(await screen.findByText("End the day in the app")).toBeTruthy();
  });

  it("with no plan, runs your own chain and remembers ticks on the device", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url === "/api/chain-routine")
        return Promise.resolve(new Response(JSON.stringify({
          is_default: false,
          routine: [
            { id: "cat", name: "Feed cat", minutes: 5, tier: "essential" },
            { id: "shower", name: "Shower", minutes: 15, tier: "keystone" },
            { id: "skin", name: "Skincare", minutes: 10, tier: "optional", linked: true },
          ],
        }), { status: 200 }));
      return Promise.resolve(new Response("{}", { status: 404 }));
    }));
    render(<TodayPage voice="plain" />);
    expect(await screen.findByText("Shower first?")).toBeTruthy();
    // Skincare waits for the shower.
    expect(screen.queryByText("Skincare")).toBeNull();
    fireEvent.click(screen.getAllByText("done")[1]); // shower
    expect(await screen.findByText("Skincare")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("traverse.today")!).done).toEqual(["routine:shower"]);
  });
});

describe("TodayPage — an afternoon anchor on a day you've been up since 8", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 14, 30));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

  const t = (h: number, m = 0) => new Date(2026, 11, 22, h, m).toISOString();
  const blocks = [
    { id: "teeth", planId: "p", activityName: "Brush teeth", activityType: "routine", isFixed: true, sequenceOrder: 1, status: "pending", startTime: t(15, 13), endTime: t(15, 18), metadata: { role: { type: "chain-step", required: true }, anchor_id: "rg", commitment_envelope: { envelope_id: "e", envelope_type: "prep" } } },
    { id: "shower", planId: "p", activityName: "Shower", activityType: "routine", isFixed: true, sequenceOrder: 2, status: "pending", startTime: t(15, 43), endTime: t(15, 58), metadata: { role: { type: "chain-step", required: true }, anchor_id: "rg", step_tier: "keystone", commitment_envelope: { envelope_id: "e", envelope_type: "prep" } } },
    { id: "gate", planId: "p", activityName: "Ready for Reading group", activityType: "routine", isFixed: true, sequenceOrder: 3, status: "pending", startTime: t(16, 8), endTime: t(16, 10), metadata: { role: { type: "exit-gate", required: true }, anchor_id: "rg", commitment_envelope: { envelope_id: "e", envelope_type: "prep" } } },
    { id: "rg", planId: "p", activityName: "Reading group", activityType: "commitment", isFixed: true, sequenceOrder: 4, status: "pending", startTime: t(16, 30), endTime: t(18), activityId: "rg", metadata: { role: { type: "anchor", required: true }, anchor_id: "rg", timing_signals: { travel_duration_minutes: 0 } } },
  ];

  it("asks whether getting ready is done instead of asking for teeth at 14:30; \"already done\" leaves only the call", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) =>
      Promise.resolve(isTodayMirror(url)
        ? new Response(JSON.stringify({ time_blocks: blocks, show_state_prompt: false, triage_state: {}, plan_wake_time: t(8) }), { status: 200 })
        : new Response("{}", { status: 404 }))));
    render(<TodayPage voice="plain" wakeDefault="08:00" sleepDefault="23:00" />);
    expect(await screen.findByText(/You’ve been up a while/)).toBeTruthy();
    const card = within(screen.getByRole("region", { name: "what now" }));
    expect(card.queryByText("done")).toBeNull(); // no step rows while asking
    fireEvent.click(card.getByText("Already done"));
    expect(JSON.parse(localStorage.getItem("traverse.today")!).chain).toBe("done");
    expect(await card.findByText("Ready for Reading group")).toBeTruthy();
    expect(card.queryByText("Brush teeth")).toBeNull();
  });
});

describe("TodayPage — the evening: eating counts, and tonight looks forward", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 19, 26));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

  const t = (h: number, m = 0) => new Date(2026, 11, 23, h, m).toISOString();
  const tomorrowBlocks = [
    { id: "b1", planId: "p2", activityName: "Brush teeth", activityType: "routine", isFixed: true, sequenceOrder: 1, status: "pending", startTime: t(9, 13), endTime: t(9, 18), metadata: { role: { type: "chain-step", required: true }, anchor_id: "c", commitment_envelope: { envelope_id: "e", envelope_type: "prep" } } },
    { id: "b2", planId: "p2", activityName: "Counselling", activityType: "commitment", isFixed: true, sequenceOrder: 2, status: "pending", startTime: t(10, 30), endTime: t(11, 30), activityId: "c", metadata: { role: { type: "anchor", required: true }, anchor_id: "c", timing_signals: { travel_duration_minutes: 0 } } },
  ];

  it("says when to sleep for tomorrow, and 'done' on eat something stops offering it", async () => {
    localStorage.setItem("traverse.today", JSON.stringify({ v: 1, date: "2026-12-22", reset: { space: "fine", body: "fresh" } }));
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url === "/api/daily-plan/mirror?date=2026-12-23")
        return Promise.resolve(new Response(JSON.stringify({ time_blocks: tomorrowBlocks, show_state_prompt: false, triage_state: {} }), { status: 200 }));
      return Promise.resolve(new Response("{}", { status: 404 }));
    }));
    render(<TodayPage voice="plain" wakeDefault="08:00" sleepDefault="00:00" />);
    const night = within(await screen.findByRole("region", { name: "tonight" }));
    // Usual wake 08:00 is the target; Counselling only needs you up by 09:13.
    const line = night.getByText(/Asleep around/).textContent!;
    expect(line).toContain("Up around 08:00, your usual. Counselling needs you up by 09:13, so there’s room.");
    expect(line).toContain("Asleep around 00:00 gives you 8 hours.");
    expect(night.queryByText(/late|missed|should/i)).toBeNull();

    const one = within(await screen.findByRole("region", { name: "one thing" }));
    expect(one.getByText("Eat something")).toBeTruthy(); // dinnertime
    fireEvent.click(one.getByText("Doing it"));
    fireEvent.click(await screen.findByText("done"));
    expect(JSON.parse(localStorage.getItem("traverse.today")!).basics["basic:eat"]).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Eat something")).toBeNull());
  });
});

describe("TodayPage opens on the device's copy of the day", () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
  const at = (m: number) => new Date(Date.now() + m * 60000).toISOString();
  const day = (title: string) => ({
    show_state_prompt: false, triage_state: {}, runway: null,
    time_blocks: [{
      id: "a", planId: "p1", activityName: title, activityType: "commitment", isFixed: true, sequenceOrder: 0,
      status: "pending", startTime: at(300), endTime: at(360), activityId: "a",
      metadata: { role: { type: "anchor", required: true }, anchor_id: "a" },
    }],
  });

  it("shows the saved day before the server answers, then the fresh one", async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn((url: string) =>
      isTodayMirror(url) ? new Promise<Response>(r => { answer = r; }) : Promise.resolve(new Response("{}", { status: 404 }))));
    localStorage.setItem("traverse.mirror.u1", JSON.stringify({ date: key(new Date()), data: day("Old lecture") }));
    render(<TodayPage voice="plain" userKey="u1" />);
    // No "loading": the saved copy is on screen at once.
    expect((await screen.findAllByText(/Old lecture/)).length).toBeGreaterThan(0);
    answer(new Response(JSON.stringify(day("New lecture")), { status: 200 }));
    expect((await screen.findAllByText(/New lecture/)).length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem("traverse.mirror.u1")!).data.time_blocks[0].activityName).toBe("New lecture");
  });

  it("a failed refresh keeps the saved day instead of an error", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 500 }))));
    localStorage.setItem("traverse.mirror.u1", JSON.stringify({ date: key(new Date()), data: day("Old lecture") }));
    render(<TodayPage voice="plain" userKey="u1" />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 20));
    expect(screen.getAllByText(/Old lecture/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/couldn't load your plan/i)).toBeNull();
  });

  it("ignores another person's or another day's copy", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    localStorage.setItem("traverse.mirror.u2", JSON.stringify({ date: key(new Date()), data: day("Someone else") }));
    localStorage.setItem("traverse.mirror.u1", JSON.stringify({ date: "2000-01-01", data: day("Long ago") }));
    render(<TodayPage voice="plain" userKey="u1" />);
    await new Promise(r => setTimeout(r, 20));
    expect(screen.queryByText(/Someone else|Long ago/)).toBeNull();
  });
});

describe("TodayPage: meds at their own time", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); });
  it("after dinner, the dose shows; taken hides it for the day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(new Date().setHours(19, 40, 0, 0)));
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
    render(<TodayPage voice="plain" meds={[{ id: "a", at: "19:30", label: "after dinner" }]} />);
    const meds = await screen.findByRole("region", { name: "meds" });
    expect(within(meds).getByText("Your meds, after dinner.")).toBeTruthy();
    fireEvent.click(within(meds).getByText("Taken"));
    expect(screen.queryByRole("region", { name: "meds" })).toBeNull();
  });
});
