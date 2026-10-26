'use client';
import type { CoverageState, UserProjectType } from '@go-ship/schemas';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { blueprintApi, type BlueprintEdit } from '@/lib/api-client/blueprint';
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
type Busy = null | 'loading' | 'analyzing' | 'sending' | 'refining' | 'thinking' | 'editing';
const GRILL = ['confirmed', 'grilling', 'grilled', 'tech-stack', 'tool-selected', 'prompt-ready'];

/** One project: Module 01 conversation → (user chooses) → Grill Up rounds, with a live summary. */
export function useWorkspace(projectId: string) {
  const { setLang } = useI18n();
  const router = useRouter();
  /** Optional advanced discovery chosen by the user (FR-13); kept while answering. */
  const [exploring, setExploring] = useState(false);
  const [conv, setConv] = useState<Conversation | null>(null);
  const [state, setState] = useState<BlueprintState | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [coverage, setCoverage] = useState<CoverageState | null>(null);
  const [view, setView] = useState<View>('idea');
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [reviewIds, setReviewIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<Busy>('loading');
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);
  const [locked, setLocked] = useState(false);
  const [estimatedTotal, setEstimatedTotal] = useState(0);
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
      setLocked(!!r.locked);
      setEstimatedTotal(r.estimatedTotal);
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
          await loadRound();
          await loadSummary(); // after the round: it may regenerate modules & journeys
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
    setEstimatedTotal(r.estimatedTotal);
    setHighlight(new Set([...r.diff.added, ...r.diff.updated]));
    await loadSummary();
  };

  return {
    locked,
    estimatedTotal,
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
        await loadRound();
        await loadSummary(); // after the round: it may regenerate modules & journeys
      }),
    exploring,
    answerRound: (answers: RoundAnswer[]) =>
      run('thinking', async () => {
        setReviewIds([]);
        await applyRound(await grillApi.answer(projectId, answers, exploring));
      }),
    editAnswer: (answerId: string, value: string) =>
      run('thinking', async () => {
        const r = await grillApi.edit(projectId, answerId, value, exploring);
        setReviewIds(
          (r as AnswerRoundResult & { reviewQuestionIds?: string[] }).reviewQuestionIds ?? [],
        );
        await applyRound(r);
      }),
    askMore: () =>
      run('thinking', async () => {
        setExploring(true);
        await loadRound(true);
        await loadSummary();
      }),
    /** Direct Blueprint edit; questions it resolves disappear, so the question is reloaded too. */
    editBlueprint: (edit: BlueprintEdit) =>
      run('editing', async () => {
        const r = await blueprintApi.edit(projectId, edit);
        setHighlight(new Set([...r.diff.added, ...r.diff.updated]));
        await loadRound(exploring);
        await loadSummary();
      }),
    continueToTechStack: (acknowledge: boolean) =>
      run('thinking', async () => {
        await blueprintApi.continueToTechStack(projectId, acknowledge);
        router.push(`/projects/${encodeURIComponent(projectId)}/tech-stack`);
      }),
  };
}
