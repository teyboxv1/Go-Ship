'use client';
import type { CoverageState, UserProjectType } from '@go-ship/schemas';
import { useCallback, useEffect, useRef, useState } from 'react';
import { blueprintApi } from '@/lib/api-client/blueprint';
import { grillApi } from '@/lib/api-client/grill';
import { projectsApi } from '@/lib/api-client/projects';
import type {
  AnswerRoundResult,
  BlueprintState,
  Conversation,
  Round,
  RoundAnswer,
} from '@/lib/api-client/types';
import { useI18n } from '@/lib/i18n/language-provider';

export type View = 'idea' | 'grill';
type Busy = null | 'loading' | 'analyzing' | 'sending' | 'refining' | 'thinking';
const GRILL = ['confirmed', 'grilling', 'grilled', 'tool-selected', 'prompt-ready'];

/** One project: Module 01 conversation → (user chooses) → Grill Up rounds, with a live summary. */
export function useWorkspace(projectId: string) {
  const { setLang } = useI18n();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [state, setState] = useState<BlueprintState | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [coverage, setCoverage] = useState<CoverageState | null>(null);
  const [view, setView] = useState<View>('idea');
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [reviewIds, setReviewIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<Busy>('loading');
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);
  const started = useRef(false);

  const run = useCallback(
    async (kind: Exclude<Busy, null>, fn: () => Promise<void>, retry?: () => void) => {
      setBusy(kind);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError({ message: (e as Error).message, retry: retry ?? (() => setError(null)) });
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const loadSummary = useCallback(async () => {
    try {
      setState(await blueprintApi.get(projectId));
    } catch {
      /* no summary yet */
    }
  }, [projectId]);

  const loadRound = useCallback(
    async (deeper = false) => {
      const r = await grillApi.round(projectId, deeper);
      setRound(r.round);
      setCoverage(r.coverage);
    },
    [projectId],
  );

  /** Background analysis; re-runs if newer input arrived meanwhile (never shows stale results). */
  const analyze = useCallback(async () => {
    for (let i = 0; i < 3; i++) {
      const r = await projectsApi.analyze(projectId);
      setConv(r);
      if (!r.stale) break;
    }
    await loadSummary();
  }, [projectId, loadSummary]);

  const retryAnalysis = useCallback((): void => {
    void run('analyzing', analyze, retryAnalysis);
  }, [run, analyze]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run(
      'loading',
      async () => {
        const c = await projectsApi.conversation(projectId);
        setConv(c);
        setLang(c.project.language);
        if (GRILL.includes(c.project.status)) {
          setView('grill');
          await Promise.all([loadSummary(), loadRound()]);
        } else await loadSummary();
        if (c.analysisPending) {
          setBusy('analyzing');
          await analyze();
        }
      },
      retryAnalysis,
    );
  }, [projectId, run, analyze, loadSummary, loadRound, setLang, retryAnalysis]);

  const applyRound = async (r: AnswerRoundResult) => {
    setRound(r.round);
    setCoverage(r.coverage);
    setHighlight(new Set([...r.diff.added, ...r.diff.updated]));
    await loadSummary();
  };

  return {
    conv,
    state,
    round,
    coverage,
    view,
    setView,
    highlight,
    reviewIds,
    busy,
    error,
    send: (text: string, attachmentIds: string[]) =>
      run(
        'sending',
        async () => {
          const { message } = await projectsApi.addMessage(projectId, { text, attachmentIds });
          setConv((c) =>
            c ? { ...c, messages: [...c.messages, message], analysisPending: true } : c,
          );
          setBusy('analyzing');
          await analyze();
        },
        retryAnalysis,
      ),
    editMessage: (messageId: string, text: string) =>
      run(
        'analyzing',
        async () => {
          await projectsApi.editMessage(projectId, messageId, text);
          await analyze();
        },
        retryAnalysis,
      ),
    setType: (projectType: UserProjectType) =>
      run('sending', async () => setConv(await projectsApi.update(projectId, { projectType }))),
    refine: () =>
      run('refining', async () => {
        await projectsApi.refine(projectId);
        setConv(await projectsApi.conversation(projectId));
        setView('grill');
        setBusy('thinking');
        await Promise.all([loadSummary(), loadRound()]);
      }),
    answerRound: (answers: RoundAnswer[]) =>
      run('thinking', async () => {
        setReviewIds([]);
        await applyRound(await grillApi.answer(projectId, answers));
      }),
    editAnswer: (answerId: string, value: string) =>
      run('thinking', async () => {
        const r = await grillApi.edit(projectId, answerId, value);
        setReviewIds(
          (r as AnswerRoundResult & { reviewQuestionIds?: string[] }).reviewQuestionIds ?? [],
        );
        await applyRound(r);
      }),
    askMore: () => run('thinking', () => loadRound(true)),
  };
}
