'use client';
import type { UserProjectType } from '@go-ship/schemas';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PanelIcon } from '@/components/ui/icons';
import { ErrorState, Loading } from '@/components/ui/state';
import { InputComposer, useAttachments } from '@/features/conversation';
import { useI18n } from '@/lib/i18n/language-provider';
import { AckMessage } from '../components/ack-message';
import { AnswerPair } from '../components/answer-pair';
import { BlueprintSidebar } from '../components/blueprint-sidebar';
import { DemoBanner } from '../components/demo-banner';
import { DoneCard } from '../components/done-card';
import { Thinking } from '../components/message';
import { RoundCard } from '../components/round-card';
import { UserTurn } from '../components/user-message';
import { useWorkspace } from '../hooks/use-workspace';

/** One project: idea conversation (Module 01) and Grill Up with the live Project Summary side by side. */
export function WorkspaceContainer({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  const w = useWorkspace(projectId);
  const attachments = useAttachments();
  const [text, setText] = useState('');
  const [focusKey, setFocusKey] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const conv = w.conv;
  const messages = conv?.messages ?? [];
  const lastAckId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const inGrill = w.view === 'grill';
  const grillStarted = !!conv && !['input', 'extracted'].includes(conv.project.status);
  const answers = w.state?.answers ?? [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, w.busy, w.view, w.round?.number]);

  const send = () => {
    w.send(text, attachments.readyIds);
    setText('');
    attachments.reset();
  };
  const sidebar = (onClose?: () => void) => (
    <BlueprintSidebar
      blueprint={w.state?.blueprint ?? null}
      completeness={w.state?.completeness ?? null}
      coverage={w.coverage}
      highlight={w.highlight}
      onClose={onClose}
    />
  );
  const projectType =
    conv && conv.project.projectTypeSource === 'user'
      ? (conv.project.input.projectType as UserProjectType)
      : null;
  const suggested =
    [...messages].reverse().find((m) => m.suggestedProjectType)?.suggestedProjectType ?? null;

  if (!conv)
    return w.error ? (
      <div className="p-6">
        <ErrorState message={w.error.message} />
      </div>
    ) : (
      <div className="p-6">
        <Loading />
      </div>
    );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <DemoBanner />
      <div
        className={`grid min-h-0 flex-1 ${inGrill ? 'md:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] xl:grid-cols-[minmax(0,1fr)_440px]' : ''}`}
      >
        <section className="flex min-h-0 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <h1 dir="auto" className="truncate font-serif text-xl text-ink">
                {conv.project.input.name}
              </h1>
              <Badge tone="brand">{t.status[conv.project.status]}</Badge>
            </div>
            <div className="flex items-center gap-2">
              {grillStarted && (
                <div role="tablist" className="inline-flex rounded-xl bg-hover p-0.5 text-[13px]">
                  {(['idea', 'grill'] as const).map((v) => (
                    <button
                      key={v}
                      role="tab"
                      aria-selected={w.view === v}
                      onClick={() => w.setView(v)}
                      className={`h-7 rounded-[10px] px-3 transition-all ${w.view === v ? 'bg-white text-ink shadow-sm' : 'text-ink-faint hover:text-ink-soft'}`}
                    >
                      {v === 'idea' ? t.tabIdea : t.tabGrill}
                    </button>
                  ))}
                </div>
              )}
              {inGrill && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="md:hidden"
                  onClick={() => setShowSummary(true)}
                >
                  <PanelIcon /> {t.summary}
                  {w.highlight.size > 0 && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                </Button>
              )}
            </div>
          </header>

          <div className="thin-scroll flex-1 overflow-y-auto" aria-live="polite">
            <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6">
              {!inGrill &&
                messages.map((m) =>
                  m.role === 'user' ? (
                    <UserTurn
                      key={m.id}
                      message={m}
                      attachments={conv.attachments}
                      references={conv.references}
                      busy={w.busy !== null}
                      onEdit={w.editMessage}
                    />
                  ) : (
                    <AckMessage
                      key={m.id}
                      message={m}
                      actions={m.id === lastAckId && !conv.analysisPending}
                      busy={w.busy !== null}
                      onRefine={grillStarted ? () => w.setView('grill') : w.refine}
                      onAddMore={() => setFocusKey((k) => k + 1)}
                    />
                  ),
                )}
              {!inGrill && (w.busy === 'analyzing' || w.busy === 'sending') && (
                <Thinking label={t.analyzing} />
              )}
              {!inGrill && w.busy === 'refining' && <Thinking label={t.thinking} />}

              {inGrill && answers.length > 0 && (
                <ol className="space-y-1">
                  {answers.map((a, i) => (
                    <AnswerPair
                      key={a.id}
                      index={i + 1}
                      answer={a}
                      needsReview={w.reviewIds.includes(a.questionId)}
                      busy={w.busy !== null}
                      onEdit={w.editAnswer}
                    />
                  ))}
                </ol>
              )}
              {inGrill && w.busy === 'thinking' && <Thinking label={t.thinking} />}
              {inGrill && w.round && !w.round.done && w.busy !== 'thinking' && (
                <RoundCard
                  key={w.round.number + w.round.questions.map((q) => q.id).join()}
                  round={w.round}
                  busy={w.busy !== null}
                  onSubmit={w.answerRound}
                />
              )}
              {inGrill && w.round?.done && w.busy === null && (
                <DoneCard understanding={w.round.understanding} busy={false} onMore={w.askMore} />
              )}

              {w.error && (
                <ErrorState
                  message={w.error.message}
                  action={
                    <button className="underline" onClick={w.error.retry}>
                      {t.retry}
                    </button>
                  }
                />
              )}
              <div ref={endRef} />
            </div>
          </div>

          {!inGrill && (
            <div className="mx-auto w-full max-w-2xl px-4 pb-4 pt-2 sm:px-6">
              <InputComposer
                text={text}
                onText={setText}
                onSend={send}
                sending={w.busy === 'sending' || w.busy === 'analyzing'}
                attachments={attachments}
                projectType={projectType}
                suggestedType={suggested}
                onType={w.setType}
                placeholder={t.placeholderMore}
                focusKey={focusKey}
              />
              <p className="mt-2 hidden text-center text-[11px] text-ink-faint sm:block">
                {t.enterHint}
              </p>
            </div>
          )}
        </section>

        {inGrill && (
          <aside className="hidden min-h-0 border-s border-line bg-[#f7f6f1] md:block">
            {sidebar()}
          </aside>
        )}
      </div>

      {inGrill && showSummary && (
        <div
          className="fixed inset-0 z-40 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t.summary}
        >
          <button
            className="absolute inset-0 bg-ink/30"
            aria-label="Close"
            onClick={() => setShowSummary(false)}
          />
          <div className="absolute inset-y-0 end-0 w-[92%] max-w-md animate-fade-in bg-[#f7f6f1] shadow-xl">
            {sidebar(() => setShowSummary(false))}
          </div>
        </div>
      )}
    </div>
  );
}
