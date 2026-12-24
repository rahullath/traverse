// Ways to give, from env. Donation-funded, never gated: this only decides
// what the support page and Settings link to.
//
// PUBLIC_DONATION_URL: one or more links, comma-separated (e.g. a Ko-fi page
// and GitHub Sponsors). Each is named from its address, so there's nothing
// else to configure.

export interface GiveLink {
  url: string;
  name: string;
  /** What it's like for the person giving. */
  note: string;
}

const KNOWN: { host: RegExp; path?: RegExp; name: string; note: string }[] = [
  { host: /(^|\.)ko-fi\.com$/, name: 'Ko-fi', note: 'card or PayPal, no account needed, one-off or monthly' },
  { host: /(^|\.)github\.com$/, path: /^\/sponsors\//, name: 'GitHub Sponsors', note: 'with a GitHub account, one-off or monthly' },
  { host: /(^|\.)buymeacoffee\.com$/, name: 'Buy Me a Coffee', note: 'card, no account needed' },
  { host: /(^|\.)liberapay\.com$/, name: 'Liberapay', note: 'a non-profit platform, recurring' },
  { host: /(^|\.)opencollective\.com$/, name: 'Open Collective', note: 'spending is public' },
  { host: /(^|\.)paypal\.(me|com)$/, name: 'PayPal', note: 'with a PayPal account or card' },
  { host: /(^|\.)buy\.stripe\.com$/, name: 'Card', note: 'a secure Stripe checkout' },
];

export function giveLinks(raw: string | undefined): GiveLink[] {
  return (raw ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .flatMap(url => {
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        return [];
      }
      if (u.protocol !== 'https:') return [];
      const k = KNOWN.find(k => k.host.test(u.hostname) && (!k.path || k.path.test(u.pathname)));
      return [{ url: u.toString(), name: k?.name ?? u.hostname.replace(/^www\./, ''), note: k?.note ?? '' }];
    });
}
