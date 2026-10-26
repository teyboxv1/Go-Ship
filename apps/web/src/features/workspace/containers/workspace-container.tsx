'use client';
import type { UserProjectType } from '@go-ship/schemas';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { homeHref, notifyProgress } from '@/features/project-steps';
import { ErrorState, Loading } from '@/components/ui/state';
import { InputComposer, useAttachments } from '@/features/conversation';
import { grillDictionary } from '@/lib/i18n/grill-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { LiveBlueprint } from '@/features/live-blueprint';
import { AckMessage } from '../components/ack-message';
import { BlueprintDrawer } from '../components/blueprint-drawer';
import { WorkspaceHeader } from '../components/workspace-header';
import { GrillThread } from '../components/grill-thread';
import { Thinking } from '../components/message';
import { UserTurn } from '../components/user-message';
import { useWorkspace } from '../hooks/use-workspace';

/** One project: idea conversation (Module 01) and Grill Up with the live Project Summary side by side. */
export function WorkspaceContainer({ projectId }: { projectId: string }) {
  const { t, lang } = useI18n();
  const g = grillDictionary[lang];
  const w = useWorkspace(projectId);
  const attachments = useAttachments();
  const [text, setText] = useState('');
  const [focusKey, setFocusKey] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const param = useSearchParams().get('view');

  // The step bar links to ?view=idea / ?view=grill; the workspace follows, and reports its own changes.
  useEffect(() => {
    if (param === 'idea' || param === 'grill') w.setView(param);
  }, [param]);
  useEffect(() => {
    if (w.busy === 'loading' || param === w.view) return;
    router.replace(`?view=${w.view}`, { scroll: false });
    notifyProgress();
  }, [w.view, w.busy === 'loading']);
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
    <LiveBlueprint
      blueprint={w.state?.blueprint ?? null}
      topics={w.round?.topics ?? w.state?.topics ?? null}
      projectName={conv?.project.input.name ?? ''}
      projectType={
        conv ? (conv.project.input.projectType === 'website' ? t.website : t.webApp) : ''
      }
      highlight={w.highlight}
      busy={w.busy !== null || w.locked}
      onEdit={w.editBlueprint}
      onClose={onClose}
    />
  );
  const ready = !!(w.round?.readiness.ready ?? w.state?.readiness.ready);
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
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 sm:px-6" aria-busy="true">
        <Loading label={g.loadingProject} />
        <div className="ms-auto h-16 w-3/4 animate-pulse rounded-2xl bg-hover" />
        <div className="h-24 w-5/6 animate-pulse rounded-2xl bg-hover" />
      </div>
    );

  return (
    <div className="flex h-[calc(100dvh-6.5rem)] flex-col">
      <div
        className={`grid min-h-0 flex-1 ${inGrill ? 'md:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] xl:grid-cols-[minmax(0,1fr)_440px]' : ''}`}
      >
        <section className="flex min-h-0 flex-col">
          <WorkspaceHeader
            name={conv.project.input.name}
            status={conv.project.status}
            view={w.view}
            canContinue={ready && !w.round?.done && !w.locked}
            hasChanges={w.highlight.size > 0}
            busy={w.busy !== null}
            onContinue={() => w.continueToTechStack(false)}
            onShowBlueprint={() => setShowSummary(true)}
          />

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

              {inGrill && (
                <GrillThread
                  answers={answers}
                  round={w.round}
                  estimatedTotal={w.estimatedTotal}
                  reviewIds={w.reviewIds}
                  busy={w.busy !== null}
                  thinking={w.busy === 'thinking'}
                  exploring={w.exploring}
                  locked={w.locked}
                  nextHref={homeHref(projectId)}
                  onAnswer={w.answerRound}
                  onEditAnswer={w.editAnswer}
                  onContinue={w.continueToTechStack}
                  onExplore={w.askMore}
                />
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
        <BlueprintDrawer label={t.summary} onClose={() => setShowSummary(false)}>
          {sidebar(() => setShowSummary(false))}
        </BlueprintDrawer>
      )}
    </div>
  );
}
