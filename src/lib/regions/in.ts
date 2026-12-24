import type { Region } from './types';

export const india: Region = {
  code: 'in',
  name: 'India',
  timeZones: ['Asia/Kolkata', 'Asia/Calcutta'],
  emergency: { text: 'In danger right now, or hurt: call 112.', href: 'tel:112' },
  urgent: [
    { name: 'Tele-MANAS', what: 'The government’s mental health line: free, 24 hours, in 20 languages.', action: 'Call 14416', href: 'tel:14416' },
    { name: 'Tele-MANAS toll-free', what: 'The same service, if the short number doesn’t connect.', action: 'Call 1800 891 4416', href: 'tel:18008914416' },
  ],
  info: [{ label: 'Tele-MANAS', href: 'https://telemanas.mohfw.gov.in/home' }],
  checked: [{ source: 'https://telemanas.mohfw.gov.in/home', on: '2026-12' }],
};
