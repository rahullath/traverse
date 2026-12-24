// What a friend receives. Plain, specific, no hype: it should read like a
// recommendation from a person, with a link that previews properly.

export const SHARE_TITLE = 'traverse: what now?';

export function shareText(): string {
  return 'traverse is a free app for days when getting started is the hard part. It tells you the next step and when to leave, and nothing else. No streaks, no ads, no tracking.';
}

export function shareLinks(url: string) {
  const text = shareText();
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
    email: `mailto:?subject=${encodeURIComponent('Thought this might help: traverse')}&body=${encodeURIComponent(`${text}\n\n${url}`)}`,
    sms: `sms:?&body=${encodeURIComponent(`${text} ${url}`)}`,
  };
}
