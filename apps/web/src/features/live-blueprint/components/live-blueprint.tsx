'use client';
import type { Blueprint, TopicMap } from '@go-ship/schemas';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import type { OnEdit } from '../edits';
import { BpSection } from './bp-section';
import { JourneySection } from './journey-section';
import { ModulesSection } from './modules-section';
import { ItemList, OverviewSection } from './overview-section';
import { TopicChips } from './topic-chips';
import { UnresolvedSection } from './unresolved-section';

export interface LiveBlueprintProps {
  blueprint: Blueprint | null;
  topics: TopicMap | null;
  projectName: string;
  projectType: string;
  /** Ids changed by the last answer or edit — highlighted (5.3). */
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
  onClose?: () => void;
}

/** Right panel: the evolving product definition, sections A–E, editable in place (FR-09/10). */
export function LiveBlueprint({
  blueprint: bp,
  topics,
  projectName,
  projectType,
  highlight,
  busy,
  onEdit,
  onClose,
}: LiveBlueprintProps) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const common = { highlight, busy, onEdit };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div>
          <h2 className="font-semibold tracking-tight text-lg text-ink">{d.title}</h2>
          <p className="text-xs text-ink-faint">
            {d.hint}
            {bp ? ` · v${bp.version}` : ''}
          </p>
        </div>
        {onClose && (
          <button
            className="rounded-lg px-2 py-1 text-sm text-ink-faint hover:bg-hover"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        )}
      </div>
      <div className="thin-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {!bp ? (
          <div className="space-y-3" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-hover" />
            ))}
          </div>
        ) : (
          <>
            {topics && <TopicChips topics={topics} />}
            <OverviewSection blueprint={bp} name={projectName} type={projectType} {...common} />
            <ModulesSection blueprint={bp} {...common} />
            <JourneySection journeys={bp.journeys} {...common} />
            <BpSection letter="D" title={d.ui}>
              <ItemList
                items={bp.uiDirection}
                section="uiDirection"
                addLabel={d.addUi}
                {...common}
              />
            </BpSection>
            <UnresolvedSection blueprint={bp} {...common} />
          </>
        )}
      </div>
    </div>
  );
}
