import { DEFAULT_ANCHOR_CONFIG, type AnchorType } from "./types";

/**
 * Client-safe anchor type suggestion from a title. Mirrors the keyword
 * order used by AnchorService.classifyAnchorType so the plan screen's
 * pre-selection matches what calendar-sourced anchors get server-side.
 */
export function suggestAnchorType(title: string): AnchorType {
  const text = title.toLowerCase();
  const has = (words: string[]) => words.some((w) => text.includes(w));
  const c = DEFAULT_ANCHOR_CONFIG;
  if (has(c.workshopKeywords)) return "workshop";
  if (has(c.classKeywords)) return "class";
  if (has(c.seminarKeywords)) return "seminar";
  if (has(c.appointmentKeywords)) return "appointment";
  return "other";
}

/**
 * How late is fine, guessed from the kind of thing, until the user says.
 * An appointment slot is strict; a class or a call can be joined late.
 */
export function defaultLateOk(type: AnchorType): number {
  if (type === "appointment") return 0;
  if (type === "class" || type === "seminar" || type === "workshop") return 10;
  return 5;
}

export const LATE_OK_CHOICES = [0, 5, 10, 15, 30] as const;
