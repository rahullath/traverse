import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/auth/simple-multi-user", () => ({
  createServerAuth: () => ({
    getUser: async () => ({ id: "user-1" }),
    requireAuth: async () => ({ id: "user-1" }),
    supabase: { from: auth.from },
  }),
}));

import { handleApiError } from "@/lib/triage/error-handler";
import { GET as travelGet } from "@/pages/api/location-travel-profiles/index";
import { GET as sourcesGet } from "@/pages/api/calendar/sources";

const SECRET = 'relation "private_table" does not exist';

describe("internal error text stays on the server", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const query: any = { select: () => query, eq: () => query, order: async () => ({ data: null, error: { message: SECRET } }) };
    auth.from.mockReturnValue(query);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    SECRET,
    "invalid input syntax for private_table",
    "connection to private_table lost",
  ])("the shared handler doesn't repeat %s", (message) => {
    for (const error of [new Error(message), message]) {
      expect(JSON.stringify(handleApiError(error).response)).not.toContain("private_table");
    }
  });

  it.each([
    ["travel places", travelGet],
    ["calendar sources", sourcesGet],
  ])("%s answer plainly and log the cause", async (_name, get) => {
    const res = (await get({ cookies: {} } as any)) as Response;
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("private_table");
    expect(console.error).toHaveBeenCalled();
  });
});
