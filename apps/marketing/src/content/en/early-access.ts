import type { EarlyAccessCopy } from '../types';

/** Early-access section: replaces the reference's pricing. The form stays disabled until M5. */
export const earlyAccessCopy = (brand: string): EarlyAccessCopy => ({
  kicker: 'Early access',
  title: 'Be first to plan with it.',
  lead: `${brand} is in private development. Leave your email and we’ll invite you when early access opens.`,
  pointsLabel: 'What early access members get',
  points: [
    'Early access to upcoming releases',
    'Opportunities to share product feedback',
    'Updates on new features and improvements, with consent',
  ],
  form: {
    legend: 'Join the waitlist',
    emailLabel: 'Email address',
    emailPlaceholder: 'you@example.com',
    updatesLabel: 'Also send me occasional product updates',
    submit: 'Join the waitlist',
    notOpenYet: 'The waitlist opens here soon.',
    confirmNote: 'We’ll ask you to confirm your email.',
    privacyPrefix: 'How we handle your email:',
    privacyLink: { label: 'Privacy', href: '/privacy' },
  },
});
