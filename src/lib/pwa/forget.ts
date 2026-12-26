// What this browser keeps so Today opens offline is one person's day.
// Signing out or deleting the account clears it, including ticks that never
// got sent (they'd otherwise go to whoever signs in next). The saved page
// itself is dropped by the service worker (public/sw.js) on the same request.
const KEPT = ["traverse.mirror.", "traverse.routine."];
const QUEUE = "meshos-offline-queue-v1";

export function forgetDay(storage: Storage = window.localStorage): void {
  try {
    for (const key of Object.keys(storage)) {
      if (key === QUEUE || KEPT.some((p) => key.startsWith(p)))
        storage.removeItem(key);
    }
  } catch {
    /* storage blocked: nothing was kept */
  }
}
