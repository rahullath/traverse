import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { REGION_KEY } from "@/lib/regions";
import { HelpCard, HelpQuiet } from "@/components/tv";

describe("crisis signposting", () => {
  beforeEach(() => localStorage.setItem(REGION_KEY, "gb"));

  it("Settings lists the urgent lines with working links, and Talking Therapies self-referral", () => {
    render(<HelpCard />);
    const card = within(screen.getByRole("region", { name: "if it's more than a hard day" }));
    const link = (name: RegExp) => card.getByRole("link", { name }).getAttribute("href");
    expect(link(/Call 111/)).toBe("tel:111");
    expect(link(/Call 116 123/)).toBe("tel:116123");
    expect(link(/Text SHOUT to 85258/)).toBe("sms:85258?&body=SHOUT");
    expect(link(/999/)).toBe("tel:999");
    expect(link(/Find your local service/)).toBe(
      "https://www.nhs.uk/service-search/mental-health/find-an-nhs-talking-therapies-service",
    );
    expect(card.getByText(/option 2/)).toBeTruthy();
    expect(card.getByText(/isn’t a crisis service/)).toBeTruthy();
  });

  it("inside 'can't get going' it's one quiet line, closed until tapped", () => {
    const { container } = render(<HelpQuiet />);
    const details = container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(screen.getByText("If this is more than stuck")).toBeTruthy();
    // Still in the page for screen readers and find-in-page once opened.
    expect(details.querySelector('a[href="tel:111"]')).toBeTruthy();
  });

  it("shows the device's country, and the user can change it", () => {
    localStorage.setItem(REGION_KEY, "in");
    render(<HelpCard />);
    expect(screen.getByRole("link", { name: /Call 14416/ }).getAttribute("href")).toBe("tel:14416");
    fireEvent.change(screen.getByLabelText("which country's help to show"), { target: { value: "us" } });
    expect(screen.getByRole("link", { name: /Call 988/ }).getAttribute("href")).toBe("tel:988");
    expect(localStorage.getItem(REGION_KEY)).toBe("us");
  });

  it("somewhere without checked numbers points to a directory", () => {
    localStorage.setItem(REGION_KEY, "xx");
    render(<HelpCard />);
    expect(screen.getByRole("link", { name: /Find one near you/ }).getAttribute("href")).toBe("https://findahelpline.com");
  });
});
