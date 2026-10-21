import type { FormValues } from '../../hooks/use-project-form';

export const PROJECT_TYPES = [
  ['not-sure', 'Not sure yet'],
  ['landing-page', 'Landing page'],
  ['web-app', 'Web app'],
  ['saas-dashboard', 'SaaS dashboard'],
  ['other', 'Other'],
] as const satisfies readonly (readonly [FormValues['projectType'], string])[];

export const EXPERTISE = [
  ['non-technical', 'Non-technical'],
  ['semi-technical', 'Semi-technical'],
  ['vibe-coder', 'Vibe coder'],
] as const satisfies readonly (readonly [FormValues['expertise'], string])[];
