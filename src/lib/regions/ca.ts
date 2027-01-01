import type { Region } from './types';

export const ca: Region = {
  code: 'ca',
  name: 'Canada',
  timeZones: ['America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax', 'America/St_Johns', 'America/Regina', 'America/Montreal', 'America/Moncton', 'America/Whitehorse', 'America/Yellowknife', 'America/Iqaluit'],
  emergency: { text: 'In danger right now, or hurt: call 911.', href: 'tel:911' },
  urgent: [
    { name: '9-8-8 Suicide Crisis Helpline', what: 'Talk to a trained responder, free, 24 hours, English or French.', action: 'Call 988', href: 'tel:988' },
    { name: '9-8-8 by text', what: 'If talking is too much: text, free, 24 hours.', action: 'Text 988', href: 'sms:988' },
  ],
  therapy: {
    name: 'Mental health support by province',
    what: 'What’s free and how to get it depends on where you live. This is the government’s list.',
    action: 'Find your province or territory',
    href: 'https://www.canada.ca/en/public-health/services/mental-health-services/mental-health-get-help.html',
  },
  checked: [{ source: 'https://mentalhealthcommission.ca/catalyst/988-launches-in-canada/', on: '2026-12' }, { source: 'https://www.canada.ca/en/public-health/services/mental-health-services/mental-health-get-help.html', on: '2027-01' }],
};
