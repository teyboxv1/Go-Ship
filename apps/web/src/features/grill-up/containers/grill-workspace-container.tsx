'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/state';
import { BlueprintPanel } from '@/features/blueprint';
import { AnswerHistory } from '../components/answer-history';
import { CoverageCard } from '../components/coverage-card';
import { DoneCard } from '../components/done-card';
import { QuestionCard } from '../components/question-card';
import { useGrill } from '../hooks/use-grill';

type Tab = 'questions' | 'blueprint';

/** Two panels: conversation (left) + live Blueprint (right). Tabs on mobile. */
export function GrillWorkspaceContainer({ projectId }: { projectId: string }) {
  const g = useGrill(projectId);
  const [tab, setTab] = useState<Tab>('questions');

  if (!g.state)
    return g.error ? (
      <ErrorState
        message={g.error}
        action={
          <Link className="underline" href={`/projects/${projectId}`}>
            Back to project
          </Link>
        }
      />
    ) : (
      <Loading />
    );

  const tabClass = (t: Tab) =>
    `flex-1 rounded-md px-3 py-1.5 text-sm ${tab === t ? 'bg-white shadow-sm font-medium' : 'text-muted'}`;
  return (
    <div className="space-y-4">
      <div>
        <Link href={`/projects/${projectId}`} className="text-sm text-muted hover:underline">
          ← {g.state.project.input.name}
        </Link>
        <h1 className="text-2xl font-semibold">Grill Up</h1>
      </div>
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 lg:hidden" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'questions'}
          className={tabClass('questions')}
          onClick={() => setTab('questions')}
        >
          Questions
        </button>
        <button
          role="tab"
          aria-selected={tab === 'blueprint'}
          className={tabClass('blueprint')}
          onClick={() => setTab('blueprint')}
        >
          Blueprint {g.highlight.size > 0 && <span className="text-amber-600">•</span>}
        </button>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className={`space-y-4 ${tab === 'questions' ? '' : 'hidden lg:block'}`}>
          {g.error && <ErrorState message={g.error} />}
          {g.coverage && <CoverageCard coverage={g.coverage} />}
          {g.question ? (
            <QuestionCard
              key={g.question.id}
              question={g.question}
              busy={g.busy}
              onAnswer={(v) => g.answer(v)}
              onSkip={() => g.answer('', true)}
            />
          ) : g.busy ? (
            <Loading label="Thinking of the next question…" />
          ) : (
            <DoneCard busy={g.busy} onDeeper={g.deeper} />
          )}
          <AnswerHistory
            answers={g.state.answers}
            reviewQuestionIds={g.reviewIds}
            busy={g.busy}
            onEdit={g.edit}
          />
        </div>
        <aside
          className={`lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto ${tab === 'blueprint' ? '' : 'hidden lg:block'}`}
        >
          <Card>
            <h2 className="mb-3 font-semibold">Live Blueprint</h2>
            <BlueprintPanel blueprint={g.state.blueprint} highlightIds={g.highlight} />
          </Card>
        </aside>
      </div>
    </div>
  );
}
