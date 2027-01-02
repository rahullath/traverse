// What a feedback message may contain. Pure, so the API and tests share it.

export const FEEDBACK_KINDS = ['idea', 'problem', 'kind_words', 'other'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const MAX_MESSAGE = 2000;

/**
 * Sibling projects (unemployed's guide, and every self-hosted copy of it on its
 * own address) send feedback here too, with a page like "/unemployed/jobs".
 * Any origin may post because anyone may post: nothing can be read back, and
 * cookies are never accepted cross-origin, so a message from elsewhere is
 * always anonymous.
 */
export const FEEDBACK_CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export interface Feedback {
  kind: FeedbackKind;
  message: string;
  page: string | null;
  contact: string | null;
}

export type Parsed = { ok: true; value: Feedback } | { ok: false; error: string } | { ok: 'bot' };

const clip = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

export function parseFeedback(body: unknown): Parsed {
  const b = (body ?? {}) as Record<string, unknown>;
  // A field people never see: only bots fill it in.
  if (typeof b.website === 'string' && b.website.trim()) return { ok: 'bot' };
  const kind = FEEDBACK_KINDS.includes(b.kind as FeedbackKind) ? (b.kind as FeedbackKind) : 'other';
  const message = typeof b.message === 'string' ? b.message.trim() : '';
  if (!message) return { ok: false, error: 'Write a few words first.' };
  if (message.length > MAX_MESSAGE) return { ok: false, error: `That's a lot. Keep it under ${MAX_MESSAGE} characters, or send it in two.` };
  const page = clip(b.page, 200);
  return {
    ok: true,
    value: { kind, message, page: page && page.startsWith('/') ? page : null, contact: clip(b.contact, 200) },
  };
}

/** One line for a chat webhook (Discord or Slack), so feedback is seen, not just stored. */
export function webhookText(f: Feedback, signedIn: boolean): string {
  const label = { idea: 'Idea', problem: 'Problem', kind_words: 'Kind words', other: 'Feedback' }[f.kind];
  return `${label}${f.page ? ` (${f.page})` : ''}${signedIn ? ', signed in' : ''}${f.contact ? `, reply to: ${f.contact}` : ''}\n${f.message}`;
}
