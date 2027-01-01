import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import PlanPage from "@/components/plan/PlanPageContent";

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("PlanPage", () => {
  let generateBodies: any[];

  beforeEach(() => {
    generateBodies = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.startsWith("/api/calendar/events")) return json({ events: [] });
        if (url.startsWith("/api/location-travel-profiles"))
          return json({ profiles: [{ id: "p1", label: "City Centre", travel_minutes: 30, departure_slots: [], strict_by_default: true }] });
        if (url === "/api/daily-plan/generate") {
          generateBodies.push(JSON.parse(String(init?.body)));
          return json({ plan: { timeBlocks: [] } });
        }
        return json({});
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  afterEach(() => vi.useRealTimers());

  const at = (h: number, m = 0) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(new Date().setHours(h, m, 0, 0)));
  };
  const addAnchor = (name: string, time: string, minutes?: number) => {
    fireEvent.change(screen.getByLabelText("anchor name"), { target: { value: name } });
    fireEvent.change(screen.getByLabelText("anchor time"), { target: { value: time } });
    if (minutes) fireEvent.change(screen.getByLabelText("anchor duration"), { target: { value: String(minutes) } });
    fireEvent.click(screen.getByText("Add this anchor"));
  };

  it("takes an anchor as long as a work shift", async () => {
    at(18, 40);
    render(<PlanPage voice="plain" anchorless="choice" wakeDefault="08:00" sleepDefault="00:00" />);
    addAnchor("Work", "09:00", 480);
    expect(screen.getByRole("list", { name: "anchors for tomorrow" }).textContent).toContain("8 h");
    fireEvent.click(screen.getByText("Continue with this anchor"));
    fireEvent.click(screen.getByText("A bit foggy."));
    fireEvent.click(await screen.findByText(/At home or online/));
    await waitFor(() => expect(generateBodies).toHaveLength(1));
    const [a] = generateBodies[0].manualAnchors;
    expect(+new Date(a.end_time) - +new Date(a.start_time)).toBe(8 * 3600_000);
  });

  it("choosing every <weekday> while adding saves it to the usual week", async () => {
    at(18, 40);
    const posts: any[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (url === "/api/usual-week") {
        const body = JSON.parse(String(init?.body));
        posts.push(body);
        return json({ anchor: { id: "22222222-2222-2222-2222-222222222222" } });
      }
      if (url === "/api/daily-plan/generate") { generateBodies.push(JSON.parse(String(init?.body))); return json({ plan: { timeBlocks: [] } }); }
      if (url.startsWith("/api/location-travel-profiles")) return json({ profiles: [] });
      return json({ events: [], anchors: [], changes: [], kinds: {}, planned: null });
    }));
    render(<PlanPage voice="plain" anchorless="choice" wakeDefault="08:00" sleepDefault="00:00" />);
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][tomorrow.getDay()];
    fireEvent.change(screen.getByLabelText("anchor name"), { target: { value: "Swim" } });
    fireEvent.change(screen.getByLabelText("anchor time"), { target: { value: "09:00" } });
    fireEvent.change(screen.getByLabelText("repeats"), { target: { value: "this" } });
    fireEvent.click(screen.getByText("Add this anchor"));
    expect(screen.getByRole("list", { name: "anchors for tomorrow" }).textContent).toMatch(new RegExp(`every ${day.slice(0, 3)}`));
    fireEvent.click(screen.getByText("Continue with this anchor"));
    fireEvent.click(screen.getByText("A bit foggy."));
    fireEvent.click(await screen.findByText(/At home or online/));
    await waitFor(() => expect(generateBodies).toHaveLength(1));
    expect(posts[0]).toMatchObject({ action: "save", anchor: { title: "Swim", weekdays: [tomorrow.getDay()], start_time: "09:00" } });
    expect(generateBodies[0].manualAnchors[0].usual_anchor_id).toBe("22222222-2222-2222-2222-222222222222");
  });

  it("opens on the usual week, keeps a change to one day, and asks travel only for new anchors", async () => {
    at(18, 40);
    const posts: any[] = [];
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const wd = tomorrow.getDay();
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (url.startsWith("/api/usual-week") && !init?.method) {
        return json({
          anchors: [{ id: "11111111-1111-1111-1111-111111111111", title: "Lecture", weekdays: [wd], start_time: "10:00", minutes: 60, anchor_type: "class", location_label: "Uni", travel_minutes: 30, max_late_minutes: 10, soft: false }],
          changes: [], kinds: {}, planned: null,
        });
      }
      if (url === "/api/usual-week") { posts.push(JSON.parse(String(init?.body))); return json({ ok: true }); }
      if (url === "/api/daily-plan/generate") { generateBodies.push(JSON.parse(String(init?.body))); return json({ plan: { timeBlocks: [] } }); }
      if (url.startsWith("/api/location-travel-profiles")) return json({ profiles: [] });
      return json({ events: [] });
    }));
    render(<PlanPage voice="plain" anchorless="choice" wakeDefault="08:00" sleepDefault="00:00" />);
    await screen.findByRole("button", { name: "change Lecture" });
    // Move it for this day only.
    fireEvent.click(screen.getByRole("button", { name: "change Lecture" }));
    fireEvent.change(screen.getByLabelText("Lecture: time"), { target: { value: "11:00" } });
    expect(screen.getByText("just this day")).toBeTruthy();
    fireEvent.click(screen.getByText("Continue with this anchor"));
    fireEvent.click(screen.getByText("A bit foggy."));
    // It already knows how you get there: straight to the plan.
    await waitFor(() => expect(generateBodies).toHaveLength(1));
    expect(posts).toEqual([expect.objectContaining({ action: "day", change: expect.objectContaining({ usual_anchor_id: "11111111-1111-1111-1111-111111111111", start_time: "11:00", minutes: 60 }) })]);
    expect(generateBodies[0].manualAnchors[0]).toMatchObject({ title: "Lecture", location_label: "Uni", location_travel_minutes: 30, usual_anchor_id: "11111111-1111-1111-1111-111111111111" });
    expect(new Date(generateBodies[0].manualAnchors[0].start_time).getHours()).toBe(11);
  });

  it("in the evening it plans tomorrow, takes several anchors, and asks travel for each", async () => {
    at(18, 40);
    render(<PlanPage voice="plain" anchorless="choice" wakeDefault="08:00" sleepDefault="00:00" />);
    expect(screen.getByText(/build a chain · tomorrow/)).toBeTruthy();

    addAnchor("NHS Teams", "10:00");
    addAnchor("TLScontact", "12:45");
    expect(screen.getByRole("list", { name: "anchors for tomorrow" }).querySelectorAll("li")).toHaveLength(2);
    // Each row is one summary line; type and lateness are pre-filled behind "change".
    expect(screen.getByRole("list", { name: "anchors for tomorrow" }).textContent).toMatch(/1 h · 5 min late is ok/);
    fireEvent.click(screen.getByRole("button", { name: "change TLScontact" }));
    expect((screen.getByLabelText("TLScontact: what kind") as HTMLSelectElement).value).toBe("other");
    expect((screen.getByLabelText("TLScontact: how late is ok") as HTMLSelectElement).value).toBe("5");
    fireEvent.change(screen.getByLabelText("TLScontact: what kind"), { target: { value: "appointment" } });
    expect((screen.getByLabelText("TLScontact: how late is ok") as HTMLSelectElement).value).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "change NHS Teams" }));
    fireEvent.change(screen.getByLabelText("NHS Teams: how late is ok"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("NHS Teams: what kind"), { target: { value: "class" } });
    // The user's own choice stays when the type changes.
    expect((screen.getByLabelText("NHS Teams: how late is ok") as HTMLSelectElement).value).toBe("15");
    fireEvent.click(screen.getByText("Continue with 2 anchors"));
    fireEvent.click(screen.getByText("A bit foggy."));

    // A Teams call: "no travel" comes first and says why.
    expect(screen.getByText("How do you get to NHS Teams?")).toBeTruthy();
    const first = screen.getAllByRole("button")[0];
    expect(first.textContent).toMatch(/no travel.*looks like a call/);
    fireEvent.click(first);
    expect(screen.getByText("How do you get to TLScontact?")).toBeTruthy();
    await screen.findByText("City Centre");
    expect(screen.getAllByRole("button")[0].textContent).toMatch(/City Centre/);
    fireEvent.click(screen.getByText("City Centre"));

    await waitFor(() => expect(generateBodies).toHaveLength(1));
    const body = generateBodies[0];
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    expect(body.date).toBe(`${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`);
    expect(body.manualAnchors.map((a: any) => [a.title, a.location_label, a.location_travel_minutes])).toEqual([
      ["NHS Teams", null, 0],
      ["TLScontact", "City Centre", 30],
    ]);
    expect(body.manualAnchors.map((a: any) => [a.anchor_type, a.max_late_minutes])).toEqual([["class", 15], ["appointment", 0]]);
    expect(new Date(body.wakeTime).getDate()).toBe(tomorrow.getDate());
    expect(new Date(body.wakeTime).getHours()).toBe(8);
    // 00:00 sleep rolls over to after wake
    expect(+new Date(body.sleepTime)).toBeGreaterThan(+new Date(body.wakeTime));
    expect(screen.getByText(/It'll be on Today tomorrow/)).toBeTruthy();

    // Each anchor's travel is on the result, and fixable without starting over.
    const travel = screen.getByRole("region", { name: "travel per anchor" });
    expect(travel.textContent).toMatch(/NHS Teams.*no travel.*TLScontact.*City Centre · 30 min/);
    fireEvent.click(screen.getByLabelText("change travel for TLScontact"));
    expect(screen.getByText("How do you get to TLScontact?")).toBeTruthy();
    fireEvent.click(screen.getByText("At home or online, no travel"));
    await waitFor(() => expect(generateBodies).toHaveLength(2));
    expect(generateBodies[1].manualAnchors[0].location_label).toBeNull();
    expect(generateBodies[1].manualAnchors[1].location_label).toBeNull();
  });

  it("an anchor can be removed, and switching day starts the list over", () => {
    at(10);
    render(<PlanPage voice="plain" anchorless="choice" />);
    expect(screen.getByText(/build a chain · today/)).toBeTruthy();
    addAnchor("Shift", "14:00");
    addAnchor("Call mum", "19:00");
    fireEvent.click(screen.getByRole("button", { name: "remove Shift" }));
    expect(screen.getByText("Continue with this anchor")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "tomorrow" }));
    expect(screen.queryByText(/Continue with/)).toBeNull();
  });

  it("anchor-less: a suggestion pre-fills a real anchor for the chain builder", async () => {
    at(10);
    render(<PlanPage voice="plain" anchorless="choice" />);
    fireEvent.click(screen.getByText("Nothing fixed today"));
    fireEvent.click(screen.getByText("Find an anchor"));
    fireEvent.click(screen.getByText("The next time you eat."));
    expect((screen.getByLabelText("anchor name") as HTMLInputElement).value).toBe("Eat something");
  });

  it("anchor-less: gentle start generates a plan with no anchor and clears manual anchors", async () => {
    at(10);
    render(<PlanPage voice="plain" anchorless="refuse" />);
    fireEvent.click(screen.getByText("Nothing fixed today"));
    fireEvent.click(screen.getByText("A gentle start, no anchor"));
    await waitFor(() => expect(generateBodies).toHaveLength(1));
    expect(generateBodies[0].manualAnchors).toEqual([]);
    expect(generateBodies[0].replaceManualAnchors).toBe(true);
  });

  it("today, rejects an anchor time that has already passed", () => {
    at(15);
    render(<PlanPage voice="plain" anchorless="choice" />);
    addAnchor("Too late", "09:00");
    expect(screen.getByRole("alert").textContent).toMatch(/has passed today/);
    expect(screen.queryByText(/Continue with/)).toBeNull();
  });
});
