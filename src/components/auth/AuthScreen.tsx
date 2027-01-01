// src/components/auth/AuthScreen.tsx — sign in / sign up. The account exists to
// hold onboarding presets, calendar links, and travel profiles across devices.
import React, { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "../../lib/auth/context";
import { authClient } from "../../lib/auth/config";
import { mapSupabaseError } from "../../lib/auth/errors";
import { syncSessionWithServer } from "../../lib/auth/session-sync";
import type { OAuthProvider } from "../../lib/auth/types";
import { Display, Label, Prose, Seg } from "../tv";
import { GuestStart } from "./GuestStart";

// Real marks, drawn as SVG: the Apple logo character only exists on Apple
// devices and shows as an empty box everywhere else.
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
    <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
);
const AppleMark = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
    <path d="M16.37 12.6c.02 2.6 2.29 3.47 2.31 3.48-.02.06-.36 1.24-1.19 2.45-.72 1.05-1.47 2.09-2.64 2.11-1.15.02-1.52-.68-2.84-.68-1.32 0-1.73.66-2.82.7-1.13.04-1.99-1.13-2.72-2.18-1.48-2.14-2.61-6.05-1.09-8.69.75-1.31 2.1-2.14 3.57-2.16 1.11-.02 2.16.75 2.84.75.68 0 1.95-.93 3.29-.79.56.02 2.13.23 3.14 1.7-.08.05-1.87 1.09-1.85 3.26zM14.2 4.22c.6-.73 1.01-1.74.9-2.75-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.23z" />
  </svg>
);
const GitHubMark = () => (
  <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

const OAUTH_PROVIDERS: { k: OAuthProvider; label: string; mark: React.ReactNode }[] = [
  { k: "google", label: "Continue with Google", mark: <GoogleMark /> },
  { k: "apple", label: "Continue with Apple", mark: <AppleMark /> },
  { k: "github", label: "Continue with GitHub", mark: <GitHubMark /> },
];


interface FieldProps {
  label: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
}

function Field({ label, type, value, onChange, placeholder, required, autoComplete }: FieldProps) {
  const id = "f-" + label.replace(/\s+/g, "-");
  return (
    <label className="tv-field" htmlFor={id}>
      <span className="tv-field__label">{label}</span>
      <input
        id={id}
        className="tv-field__input"
        type={type}
        value={value}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

type Mode = "signin" | "signup";
type Status = "idle" | "loading" | "success";

interface AuthScreenInnerProps {
  redirectTo: string;
  providers?: OAuthProvider[];
}

function AuthScreenInner({ redirectTo, providers = [] }: AuthScreenInnerProps) {
  const offered = OAUTH_PROVIDERS.filter((p) => providers.includes(p.k));
  const { user, isAuthenticated, error, signInWithEmail, signUpWithEmail, signInWithOAuth } = useAuth();

  const [mode, setModeState] = useState<Mode>("signin");
  const [status, setStatus] = useState<Status>("idle");
  const [reset, setReset] = useState(false);
  const [resetStatus, setResetStatus] = useState<"idle" | "loading" | "sent">("idle");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState(false);

  // The server reads the session from a cookie the browser sets by posting
  // it. Leave only once that has landed, or the next page sends us back here.
  const goOn = async (to: string) => {
    const { data } = await authClient.auth.getSession();
    if (data.session && !(await syncSessionWithServer(data.session))) {
      setStatus("idle");
      setLocalError("Signed in, but this device couldn’t reach the server. Check your connection and try again.");
      return;
    }
    window.location.href = to;
  };

  // Coming back from Google (back button, closed tab, cancelled): the browser
  // can restore this page as it was, buttons still "loading". Reset them, and
  // say plainly if the last try didn't finish.
  useEffect(() => {
    const reset = () => { setOauthLoading(null); setStatus((s) => (s === "loading" ? "idle" : s)); };
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) reset(); };
    const onVisible = () => { if (document.visibilityState === "visible") reset(); };
    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", onVisible);
    const why = new URLSearchParams(window.location.search).get("error");
    if (why) {
      setLocalError(why === "oauth_failed" ? "Google sign-in was cancelled or didn’t finish. Try again whenever you like." : "Signing in didn’t finish. Try again.");
      window.history.replaceState(null, "", window.location.pathname);
    }
    return () => { window.removeEventListener("pageshow", onShow); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  // Signed in on this device: go on. But if the server just sent us back here
  // (its copy of the session is gone), going on again would loop forever.
  // Then forget the stale copy and ask to sign in again.
  const handled = React.useRef(false);
  useEffect(() => {
    if (!isAuthenticated || !user || handled.current) return;
    handled.current = true;
    const KEY = "traverse.login-bounce";
    let last = 0;
    try { last = Number(sessionStorage.getItem(KEY)) || 0; } catch { /* private mode */ }
    if (Date.now() - last < 15_000) {
      try { sessionStorage.removeItem(KEY); } catch { /* noop */ }
      void authClient.auth.signOut({ scope: "local" });
      setLocalError("Your session ran out. Sign in again and you’ll be straight back.");
      return;
    }
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* noop */ }
    void goOn(redirectTo);
  }, [isAuthenticated, user, redirectTo]);

  useEffect(() => {
    if (status !== "success") return;
    const t = setTimeout(() => { void goOn(mode === "signup" ? "/onboarding" : redirectTo); }, 1400);
    return () => clearTimeout(t);
  }, [status, mode, redirectTo]);

  const setMode = (m: string) => {
    setModeState(m === "signup" ? "signup" : "signin");
    setStatus("idle");
    setLocalError(null);
    setReset(false);
    setConfirmSent(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setLocalError(null);
    if (mode === "signup") {
      const made = await signUpWithEmail(email, password, name.trim() || undefined);
      if (made === "confirm") {
        // Account made; it opens once the email link is tapped.
        setStatus("idle");
        setModeState("signin");
        setConfirmSent(true);
        return;
      }
      if ("error" in made) {
        setStatus("idle");
        setLocalError(made.error || "Could not create that account. Try again.");
        return;
      }
      setStatus("success");
      return;
    }
    const account = await signInWithEmail(email, password);
    if (account) {
      setStatus("success");
    } else {
      setStatus("idle");
      setLocalError(error || "Wrong email or password. Try again.");
    }
  };

  const oauth = async (provider: OAuthProvider) => {
    setOauthLoading(provider);
    setLocalError(null);
    const result = await signInWithOAuth(provider);
    if (result?.url) {
      window.location.href = result.url;
      return;
    }
    setOauthLoading(null);
    setLocalError(error || `Could not start ${provider} sign-in.`);
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetStatus("loading");
    setLocalError(null);
    const { error: resetError } = await authClient.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: `${window.location.origin}/reset-password?mode=update`,
    });
    if (resetError) {
      setResetStatus("idle");
      setLocalError(mapSupabaseError(resetError).userMessage);
    } else {
      setResetStatus("sent");
    }
  };

  // No blank screen while the session is checked: the server already sent a
  // signed-in visitor on to Today, so the form is almost always what's needed.

  if (status === "success") {
    return (
      <div className="tv-app">
        <main id="main" tabIndex={-1} className="tv-page tv-fade" data-screen-label="Auth · Success">
          <header className="tv-head">
            <div className="tv-head__date">traverse · account</div>
          </header>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "var(--space-3)",
              minHeight: 320,
            }}
          >
            <Label>you're in</Label>
            <Display style={{ fontSize: 26, textAlign: "center" }}>
              {mode === "signup" ? "Account created." : "Welcome back."}
            </Display>
            <Prose style={{ textAlign: "center" }}>
              {mode === "signup" ? "On to three quick questions." : "Taking you to today."}
            </Prose>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="tv-app">
      <main id="main" tabIndex={-1} className="tv-page tv-fade" data-screen-label={`Auth · ${reset ? "Reset" : mode}`}>
        <header className="tv-head">
          <div className="tv-head__date">traverse · account</div>
        </header>

        {reset ? (
          resetStatus === "sent" ? (
            <React.Fragment>
              <Label>reset password</Label>
              <Display style={{ fontSize: 26 }}>Check your email.</Display>
              <Prose>
                We sent a reset link to {resetEmail}. Follow it to set a new password and sign back in.
              </Prose>
              <button
                className="tv-btn tv-btn--ghost"
                onClick={() => {
                  setReset(false);
                  setResetStatus("idle");
                }}
              >
                <span>← back to sign in</span>
              </button>
            </React.Fragment>
          ) : (
            <React.Fragment>
              <Label>reset password</Label>
              <Display style={{ fontSize: 26 }}>Get a reset link.</Display>
              <Prose>We'll email a link to sign back in and set a new password.</Prose>
              <form className="tv-form" onSubmit={submitReset}>
                <Field
                  label="email"
                  type="email"
                  value={resetEmail}
                  onChange={setResetEmail}
                  placeholder="you@domain.com"
                  required
                  autoComplete="email"
                />
                {localError && <div className="tv-field-error">{localError}</div>}
                <button className="tv-btn tv-btn--primary" type="submit" disabled={resetStatus === "loading"}>
                  <span>{resetStatus === "loading" ? "Sending…" : "Send reset link"}</span>
                  <span className="tv-btn__hint">{resetStatus === "loading" ? "" : "→"}</span>
                </button>
              </form>
              <button
                className="tv-btn tv-btn--ghost"
                onClick={() => {
                  setReset(false);
                  setLocalError(null);
                }}
              >
                <span>← back to sign in</span>
              </button>
            </React.Fragment>
          )
        ) : (
          <React.Fragment>
            <div style={{ alignSelf: "flex-start" }}>
              <Seg value={mode} options={[{ value: "signin", label: "Sign in" }, { value: "signup", label: "Create account" }]} onChange={setMode} />
            </div>

            <Display style={{ fontSize: 28 }}>
              {mode === "signup" ? "One account, everything carried forward." : "Good to see you again."}
            </Display>
            <Prose>
              {mode === "signup"
                ? "Your chain, your hours and your places, kept so any device picks up where you left off."
                : "Sign back in to pick up your chain, your plans and any calendar links."}
            </Prose>

            {offered.length > 0 && <div className="tv-actions">
              {offered.map((p) => (
                <button
                  key={p.k}
                  className="tv-btn tv-oauth"
                  onClick={() => oauth(p.k)}
                  disabled={oauthLoading !== null}
                  type="button"
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="tv-oauth__mark" aria-hidden="true">
                      {p.mark}
                    </span>
                    <span>{p.label}</span>
                  </span>
                  <span className="tv-btn__hint">{oauthLoading === p.k ? "…" : "→"}</span>
                </button>
              ))}
            </div>}

            {offered.length > 0 && (
              <div className="tv-divider">
                <span>or with email</span>
              </div>
            )}

            <form className="tv-form" onSubmit={submit}>
              {mode === "signup" && (
                <Field label="name" type="text" value={name} onChange={setName} placeholder="Optional" autoComplete="name" />
              )}
              <Field
                label="email"
                type="email"
                value={email}
                onChange={setEmail}
                placeholder="you@domain.com"
                required
                autoComplete="email"
              />
              <Field
                label="password"
                type="password"
                value={password}
                onChange={setPassword}
                placeholder="••••••••"
                required
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />

              {mode === "signin" && (
                <button
                  type="button"
                  className="tv-btn tv-btn--ghost"
                  style={{ alignSelf: "flex-start", padding: 0 }}
                  onClick={() => setReset(true)}
                >
                  <span>Forgot your password?</span>
                </button>
              )}

              {confirmSent && (
                <p className="tv-ui-s" role="status">
                  Your account is made. Tap the link we just emailed you, then sign in here. Not there? Check spam.
                </p>
              )}
              {status === "idle" && localError && <div className="tv-field-error">{localError}</div>}

              <button className="tv-btn tv-btn--primary" type="submit" disabled={status === "loading"}>
                <span>
                  {status === "loading"
                    ? mode === "signup"
                      ? "Creating account…"
                      : "Signing in…"
                    : mode === "signup"
                      ? "Create account"
                      : "Sign in"}
                </span>
                <span className="tv-btn__hint">
                  {status === "loading" ? "" : "→"}
                </span>
              </button>
            </form>

            <p className="tv-foot-note">
              Your account keeps your chain, plans and places across devices. Nothing here is sold or shared, and there
              are no ads or tracking. <a href="/privacy" className="tv-inline-link">What’s kept</a>.
            </p>
            {/* handled: this page's "signed in, go to Today" step must not race the guest's way in. */}
            <GuestStart onStart={() => { handled.current = true; }} onReady={() => goOn("/onboarding")} />
          </React.Fragment>
        )}
      </main>
    </div>
  );
}

interface AuthScreenProps {
  redirectTo?: string;
  /** Sign-in providers switched on (see PUBLIC_OAUTH_PROVIDERS). None: email only. */
  providers?: OAuthProvider[];
}

export function AuthScreen({ redirectTo = "/today", providers = [] }: AuthScreenProps) {
  return (
    <AuthProvider>
      <AuthScreenInner redirectTo={redirectTo} providers={providers} />
    </AuthProvider>
  );
}
