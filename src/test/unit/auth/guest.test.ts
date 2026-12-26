import { describe, expect, it, vi } from "vitest";
import { guestsOn } from "@/lib/auth/guest";
import { forgetDay } from "@/lib/pwa/forget";

describe("guests", () => {
  const answer = (body: unknown, ok = true) =>
    vi.fn(async () => ({
      ok,
      json: async () => body,
    })) as unknown as typeof fetch;

  it("offers the guest way in only when Supabase has it switched on", async () => {
    vi.stubEnv("PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", "k");
    expect(
      await guestsOn(answer({ external: { anonymous_users: true } })),
    ).toBe(true);
    expect(
      await guestsOn(answer({ external: { anonymous_users: false } })),
    ).toBe(false);
    expect(await guestsOn(answer({}, false))).toBe(false);
    expect(
      await guestsOn(
        vi.fn(async () => {
          throw new Error("offline");
        }) as unknown as typeof fetch,
      ),
    ).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe("signing out", () => {
  it("clears the kept day and unsent ticks, and leaves device choices alone", () => {
    localStorage.setItem("traverse.mirror.a", "1");
    localStorage.setItem("traverse.mirror.a.next", "1");
    localStorage.setItem("traverse.routine.a", "1");
    localStorage.setItem("meshos-offline-queue-v1", "[]");
    localStorage.setItem("traverse.region", "GB");
    forgetDay();
    expect(Object.keys(localStorage)).toEqual(["traverse.region"]);
  });
});
