import type { Region } from './types';

export const au: Region = {
  code: 'au',
  name: 'Australia',
  timeZones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Perth', 'Australia/Hobart', 'Australia/Darwin', 'Australia/Canberra'],
  emergency: { text: 'In danger right now, or hurt: call Triple Zero (000).', href: 'tel:000' },
  urgent: [
    { name: 'Lifeline', what: 'Talk to a crisis supporter, 24 hours. Free from mobiles.', action: 'Call 13 11 14', href: 'tel:131114' },
    { name: 'Lifeline by text', what: 'If talking is too much: text a crisis supporter.', action: 'Text 0477 13 11 14', href: 'sms:0477131114' },
  ],
  info: [{ label: 'healthdirect', href: 'https://www.healthdirect.gov.au/mental-health' }],
  therapy: {
    name: 'Medicare Mental Health Centres',
    what: 'Free, with no referral or appointment needed. Or call 1800 595 212, weekdays 8.30am to 5pm.',
    action: 'Find your nearest centre',
    href: 'https://www.medicarementalhealth.gov.au/medicare-mental-health-centres',
  },
  checked: [{ source: 'https://www.lifeline.org.au/articles/general/contacting-lifeline', on: '2026-12' }, { source: 'https://www.medicarementalhealth.gov.au/medicare-mental-health-centres', on: '2027-01' }],
};
