import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const signUp = vi.fn();
vi.mock("@/lib/auth/context", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({
    user: null, isAuthenticated: false, error: null,
    signInWithEmail: vi.fn(), signUpWithEmail: signUp, signInWithOAuth: vi.fn(),
  }),
}));
vi.mock("../../../lib/auth/config", () => ({ authClient: {} }));

import { AuthScreen } from "@/components/auth/AuthScreen";

async function signUpWith() {
  render(<AuthScreen />);
  fireEvent.click(screen.getAllByRole("button", { name: /create account|sign up/i })[0]);
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "new@example.com" } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "long-enough-1" } });
  fireEvent.submit(screen.getByLabelText(/password/i).closest("form")!);
}

describe("sign-up", () => {
  beforeEach(() => signUp.mockReset());

  it("an account that needs its email confirmed says so, not that it failed", async () => {
    signUp.mockResolvedValue("confirm");
    await signUpWith();
    expect(await screen.findByText(/Tap the link we just emailed you/)).toBeTruthy();
    expect(screen.queryByText(/Could not create that account/)).toBeNull();
  });

  it("a real failure shows its own reason", async () => {
    signUp.mockResolvedValue({ error: "That email already has an account. Sign in instead." });
    await signUpWith();
    await waitFor(() => expect(screen.getByText(/already has an account/)).toBeTruthy());
  });
});
