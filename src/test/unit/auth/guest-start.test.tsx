import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const guestsOn = vi.fn();
vi.mock("@/lib/auth/guest", () => ({ guestsOn: () => guestsOn(), startGuest: vi.fn() }));
import { GuestStart } from "@/components/auth/GuestStart";

const show = () => render(<GuestStart onStart={() => {}} onReady={async () => {}} />);

describe("GuestStart", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens the guest form for someone promised no email", async () => {
    guestsOn.mockResolvedValue(true);
    window.history.replaceState(null, "", "/login?guest=1");
    show();
    expect(await screen.findByText("Start as a guest")).toBeTruthy();
  });

  it("stays a quiet link otherwise", async () => {
    guestsOn.mockResolvedValue(true);
    show();
    expect(await screen.findByText("Try it without an account")).toBeTruthy();
    expect(screen.queryByText("Start as a guest")).toBeNull();
  });

  it("shows nothing while guests are off", async () => {
    guestsOn.mockResolvedValue(false);
    window.history.replaceState(null, "", "/login?guest=1");
    const { container } = show();
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
  });
});
