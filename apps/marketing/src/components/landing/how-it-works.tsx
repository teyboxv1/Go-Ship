import { DemoLabel } from '@/components/ui/demo-label';
import { Section } from '@/components/ui/section';
import { SectionHeading } from '@/components/ui/section-heading';
import { Tabs } from '@/components/ui/tabs';
import type { HowItWorksCopy } from '@/content/types';
import { BeforeAfter } from './before-after';
import { RequirementTable } from './requirement-table';
import { StepExample } from './step-example';
import { Walkthrough } from './walkthrough';

/**
 * How it works: three views in one tab island. Everything inside the panels is rendered on the
 * server; the client only switches tabs and walkthrough steps.
 */
export function HowItWorks({ id, copy }: { id: string; copy: HowItWorksCopy }) {
  const steps = copy.walkthrough.steps.map((step) => ({
    title: step.title,
    stage: step.stage,
    body: step.body,
    example: <StepExample example={step.example} />,
  }));
  return (
    <Section id={id} labelledBy="how-h" className="bg-bg2">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <SectionHeading id="how-h" kicker={copy.kicker} title={copy.title} lead={copy.lead} />
        </div>
        <DemoLabel>{copy.illustrative}</DemoLabel>
      </div>
      <Tabs
        label={copy.tabsLabel}
        items={[
          {
            label: copy.tabs.walkthrough,
            panel: <Walkthrough steps={steps} labels={copy.walkthrough} />,
          },
          { label: copy.tabs.compare, panel: <BeforeAfter copy={copy.compare} /> },
          { label: copy.tabs.changes, panel: <RequirementTable copy={copy.changes} /> },
        ]}
      />
    </Section>
  );
}
