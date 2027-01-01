import type { Region } from './types';

export const ie: Region = {
  code: 'ie',
  name: 'Ireland',
  timeZones: ['Europe/Dublin'],
  emergency: { text: 'In danger right now, or hurt: call 112 or 999.', href: 'tel:112' },
  urgent: [
    { name: 'Samaritans', what: 'Talk to someone, free, 24 hours.', action: 'Call 116 123', href: 'tel:116123' },
    { name: 'Text About It', what: 'If talking is too much: text, free, 24 hours. On 48 or An Post, text 086 1800 280 instead.', action: 'Text HELLO to 50808', href: 'sms:50808?&body=HELLO' },
  ],
  info: [{ label: 'HSE mental health', href: 'https://www2.hse.ie/mental-health/' }],
  therapy: {
    name: 'HSE talk therapy',
    what: 'Free and low-cost counselling. Some needs a GP referral, some you can book yourself.',
    action: 'See what’s available',
    href: 'https://www2.hse.ie/mental-health/services-support/talk-therapy/get/',
  },
  checked: [{ source: 'https://spunout.ie/mental-health/getting-help/instant-support-services', on: '2026-12' }, { source: 'https://www2.hse.ie/mental-health/services-support/talk-therapy/get/', on: '2027-01' }],
};
