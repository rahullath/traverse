import type { Region } from './types';

export const us: Region = {
  code: 'us',
  name: 'United States',
  timeZones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Detroit', 'America/Boise', 'America/Indiana/Indianapolis', 'America/Kentucky/Louisville', 'America/Puerto_Rico'],
  emergency: { text: 'In danger right now, or hurt: call 911.', href: 'tel:911' },
  urgent: [
    { name: '988 Suicide & Crisis Lifeline', what: 'Any kind of crisis, free, 24 hours. For Spanish, press 2.', action: 'Call 988', href: 'tel:988' },
    { name: '988 by text', what: 'If talking is too much: text, free, 24 hours.', action: 'Text 988', href: 'sms:988' },
  ],
  therapy: {
    name: 'SAMHSA National Helpline',
    what: 'Free, confidential, 24 hours, English and Spanish. Points you to local mental health care, including if you have no insurance.',
    action: 'Call 1-800-662-4357',
    href: 'tel:18006624357',
  },
  checked: [{ source: 'https://www.samhsa.gov/mental-health/988/key-messages', on: '2026-12' }, { source: 'https://www.samhsa.gov/find-help/helplines/national-helpline', on: '2027-01' }],
};
