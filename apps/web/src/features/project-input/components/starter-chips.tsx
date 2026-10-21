import type { ReactNode } from 'react';
import type { FormValues } from '../hooks/use-project-form';
import { AppIcon, ChartIcon, PageIcon, SparkIcon } from './composer/icons';

const STARTERS: {
  label: string;
  icon: ReactNode;
  type: FormValues['projectType'];
  template: string;
}[] = [
  {
    label: 'Landing page',
    icon: <PageIcon />,
    type: 'landing-page',
    template:
      'A landing page for [business/product] that helps [audience] [main benefit].\nVisitors should be able to [main action, e.g. book, sign up, order].\nIt must include [sections or must-haves].',
  },
  {
    label: 'Web app',
    icon: <AppIcon />,
    type: 'web-app',
    template:
      'A web app for [who] to [main job].\nUsers can [action 1], [action 2] and [action 3].\nImportant rules: [limits, permissions, conditions].',
  },
  {
    label: 'SaaS dashboard',
    icon: <ChartIcon />,
    type: 'saas-dashboard',
    template:
      'A SaaS dashboard for [role/team] to track [what].\nIt shows [key numbers/charts] and lets them [actions].\nDifferent user roles: [roles and what each can do].',
  },
  {
    label: 'Not sure yet',
    icon: <SparkIcon />,
    type: 'not-sure',
    template:
      'I have an idea about [topic]. The problem is [problem] for [who].\nI imagine people using it to [what they would do].',
  },
];

/** Quick starts: set the project type; fill a template only into an empty box. */
export function StarterChips({
  empty,
  onPick,
}: {
  empty: boolean;
  onPick: (type: FormValues['projectType'], template: string) => void;
}) {
  return (
    <div className="flex flex-wrap justify-center gap-2" aria-label="Quick starts">
      {STARTERS.map((s) => (
        <button
          key={s.label}
          type="button"
          onClick={() => onPick(s.type, s.template)}
          title={empty ? 'Fill in a starter template' : 'Set project type'}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-transparent px-3 py-1.5 text-sm text-ink-faint transition-colors duration-150 hover:bg-hover hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          {s.icon}
          {s.label}
        </button>
      ))}
    </div>
  );
}
