import { describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/auth/simple-multi-user", () => ({ createServerAuth: () => ({ supabase: { auth: { signOut } } }) }));
import { POST } from "@/pages/api/auth/logout";

describe("sign out", () => {
  it("ends the session on this device only, as Settings says", async () => {
    vi.stubEnv("PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    await POST({ cookies: { delete: vi.fn() }, redirect: vi.fn(), request: new Request("https://t.app/api/auth/logout", { method: "POST" }) } as any);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    vi.unstubAllEnvs();
  });
});
