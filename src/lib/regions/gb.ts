import type { Region } from './types';

// England / UK services, checked against nhs.uk ("Where to get urgent help
// for mental health"). If you edit a number, check it there first.
export const gb: Region = {
  code: 'gb',
  name: 'United Kingdom',
  timeZones: ['Europe/London', 'Europe/Belfast', 'Europe/Guernsey', 'Europe/Jersey', 'Europe/Isle_of_Man'],
  emergency: { text: 'In danger right now, or hurt: call 999 or go to A&E.', href: 'tel:999' },
  urgent: [
    { name: 'NHS 111, option 2', what: 'Urgent mental health help in England, any time. Trained mental health staff.', action: 'Call 111', href: 'tel:111' },
    { name: 'Samaritans', what: 'Talk to someone, free, 24 hours. Won’t show on your phone bill.', action: 'Call 116 123', href: 'tel:116123' },
    { name: 'Shout', what: 'If talking is too much: text, free, 24 hours.', action: 'Text SHOUT to 85258', href: 'sms:85258?&body=SHOUT' },
  ],
  therapy: {
    name: 'NHS Talking Therapies',
    what: 'Free NHS therapy for low mood and anxiety in England. Most adults can refer themselves, no GP or diagnosis needed. Elsewhere in the UK, ask your GP.',
    action: 'Find your local service',
    href: 'https://www.nhs.uk/service-search/mental-health/find-an-nhs-talking-therapies-service',
  },
  info: [
    { label: 'NHS Every Mind Matters', href: 'https://www.nhs.uk/every-mind-matters/' },
    { label: 'NHS on ADHD', href: 'https://www.nhs.uk/conditions/attention-deficit-hyperactivity-disorder-adhd/' },
  ],
  checked: [{ source: 'https://www.nhs.uk/nhs-services/mental-health-services/where-to-get-urgent-help-for-mental-health/', on: '2026-12' }, { source: 'https://www.nhs.uk/nhs-services/mental-health-services/find-nhs-talking-therapies-for-anxiety-and-depression/', on: '2027-01' }],
};
