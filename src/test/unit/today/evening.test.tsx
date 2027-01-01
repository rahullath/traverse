import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { EveningCard } from "@/components/today/EveningCard";
import { WithSomeone, companyMessage } from "@/components/today/WithSomeone";
import { EVENING_IDEAS, loadEvening, nightKey, saveEvening } from "@/lib/now/evening";

const evening = new Date(2027, 0, 5, 21, 0);
const teeth = EVENING_IDEAS[0];

describe("the evening list", () => {
  beforeEach(() => localStorage.clear());

  it("is one closed line until something is picked, and nothing at all past bedtime", () => {
    render(<EveningCard now={evening} />);
    expect(screen.queryByText("Brush teeth")).toBeNull();
    fireEvent.click(screen.getByText("Make tomorrow easier"));
    fireEvent.click(screen.getByLabelText("Brush teeth"));
    expect(screen.getByLabelText("Brush teeth").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByText("that’s it"));
    expect(screen.getByText(/None is fine too/)).toBeTruthy();
    expect(loadEvening(evening).items.map(i => i.id)).toEqual(["teeth"]);
    cleanup();
    localStorage.clear();
    const { container } = render(<EveningCard now={evening} late />);
    expect(container.innerHTML).toBe("");
  });

  it("holds three at most", () => {
    saveEvening({ items: EVENING_IDEAS.slice(0, 5), done: [], small: [] }, evening);
    expect(loadEvening(evening).items).toHaveLength(3);
    render(<EveningCard now={evening} />);
    fireEvent.click(screen.getByText("change these"));
    expect((screen.getByLabelText("Wash face") as HTMLButtonElement).disabled).toBe(true);
  });

  it("the small version counts, done can be undone", () => {
    saveEvening({ items: [teeth], done: [], small: [] }, evening);
    render(<EveningCard now={evening} />);
    fireEvent.click(screen.getByLabelText("smaller: Just rinse"));
    fireEvent.click(screen.getByLabelText("done: Just rinse"));
    expect(screen.getByText(/Goodnight/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("undo: Just rinse"));
    expect(loadEvening(evening).done).toEqual([]);
  });

  it("keeps the list but forgets the night, and never says what wasn't done", () => {
    saveEvening({ items: [teeth], done: ["teeth"], small: ["teeth"] }, evening);
    expect(loadEvening(new Date(2027, 0, 6, 1, 30)).done).toEqual(["teeth"]);
    const next = new Date(2027, 0, 6, 21, 0);
    expect(loadEvening(next)).toEqual({ items: [teeth], done: [], small: [] });
    const { container } = render(<EveningCard now={next} />);
    expect(container.textContent).not.toMatch(/miss|fail|late|streak|yesterday|didn/i);
  });

  it("past bedtime, bed comes first and only the small version is offered", () => {
    saveEvening({ items: [teeth], done: [], small: [] }, evening);
    render(<EveningCard now={evening} late />);
    expect(screen.getByText(/Bed counts more/)).toBeTruthy();
    expect(screen.getByText("Just rinse")).toBeTruthy();
    expect(screen.queryByText("Brush teeth")).toBeNull();
  });

  it("until 5am it's still last night", () => {
    expect(nightKey(new Date(2027, 0, 6, 4, 59))).toBe("2027-01-05");
    expect(nightKey(new Date(2027, 0, 6, 5, 0))).toBe("2027-01-06");
  });

  it("survives broken storage", () => {
    localStorage.setItem("traverse.evening", "{nope");
    expect(loadEvening(evening).items).toEqual([]);
  });
});

describe("do it with someone", () => {
  it("is closed by default, and the message follows the length picked", () => {
    const { container } = render(<WithSomeone />);
    expect(container.querySelector("details")!.open).toBe(false);
    expect(container.textContent).toContain(companyMessage(25));
    fireEvent.click(screen.getByText("50m"));
    expect(container.textContent).toContain(companyMessage(50));
  });
});
