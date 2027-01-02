import { afterEach, describe, expect, it, vi } from "vitest";
import { siteOrigin, siteUrl } from "@/lib/site";

const HOME = "https://traverse.weltschmerz.app";

describe("the address traverse gives out", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is the real home when opened at the old address", () => {
    expect(siteUrl("/", new URL("https://dysfunction.vercel.app/share"))).toBe(`${HOME}/`);
  });

  it("is the address that served the page everywhere else", () => {
    for (const o of [HOME, "http://localhost:4321", "https://a-fork.example"]) {
      expect(siteUrl("/about", new URL(`${o}/share`))).toBe(`${o}/about`);
    }
  });

  it("is the pinned address when one is set", () => {
    vi.stubEnv("PUBLIC_SITE_URL", "https://pinned.example/");
    expect(siteUrl("/", new URL("https://dysfunction.vercel.app/"))).toBe("https://pinned.example/");
  });

  it("stays on the current address for sign-in", () => {
    expect(siteOrigin()).toBe(window.location.origin);
  });
});
