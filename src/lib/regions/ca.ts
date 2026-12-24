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
  checked: [{ source: 'https://mentalhealthcommission.ca/catalyst/988-launches-in-canada/', on: '2026-12' }],
};
