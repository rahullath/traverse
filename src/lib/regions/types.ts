// What traverse needs to know about a country: where to send someone when
// it's more than a hard day. Nothing else in the app depends on where the
// user is. One file per country; see docs/REGIONS.md to add one.

export interface HelpLine {
  name: string;
  /** One plain sentence: who it's for, cost, hours. */
  what: string;
  /** The button text, e.g. "Call 116 123". */
  action: string;
  /** tel:, sms: or https: */
  href: string;
}

export interface Region {
  /** ISO 3166-1 alpha-2, lower case. */
  code: string;
  name: string;
  /** IANA time zones that mean this country, used to guess on the device. */
  timeZones: string[];
  /** The emergency line, in one sentence. */
  emergency: { text: string; href: string };
  /** Urgent but not an emergency, most useful first. */
  urgent: HelpLine[];
  /** Free, non-urgent therapy or a health service's own guide, if there is one. */
  therapy?: { name: string; what: string; action: string; href: string };
  /** Public health pages for the public site's footer. */
  info?: { label: string; href: string }[];
  /** Where each number was checked, and when. Required for review. */
  checked: { source: string; on: string }[];
}
