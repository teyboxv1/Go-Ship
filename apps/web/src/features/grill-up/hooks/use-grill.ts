'use client';
import type { CoverageState, Question } from '@go-ship/schemas';
import { useCallback, useEffect, useState } from 'react';
import { blueprintApi } from '@/lib/api-client/blueprint';
import { grillApi } from '@/lib/api-client/grill';
import type { AnswerResult, BlueprintState } from '@/lib/api-client/types';

/** Grill Up session state: current question, Blueprint, history, highlights of the last change. */
export function useGrill(projectId: string) {
  const [state, setState] = useState<BlueprintState | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [coverage, setCoverage] = useState<CoverageState | null>(null);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [reviewIds, setReviewIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const refresh = useCallback(async () => setState(await blueprintApi.get(projectId)), [projectId]);

  const apply = async (r: AnswerResult) => {
    setQuestion(r.nextQuestion);
    setCoverage(r.coverage);
    setHighlight(new Set([...r.diff.added, ...r.diff.updated]));
    await refresh();
  };

  useEffect(() => {
    void run(async () => {
      const [s, n] = await Promise.all([blueprintApi.get(projectId), grillApi.next(projectId)]);
      setState(s);
      setQuestion(n.question);
      setCoverage(n.coverage);
    });
  }, [projectId, run]);

  const answer = (value: string, skip = false) =>
    run(async () => {
      if (!question) return;
      setReviewIds([]);
      await apply(await grillApi.answer(projectId, { questionId: question.id, value, skip }));
    });

  const edit = (answerId: string, value: string) =>
    run(async () => {
      const r = await grillApi.edit(projectId, answerId, { value });
      setReviewIds(r.reviewQuestionIds ?? []);
      await apply(r);
    });

  const deeper = () =>
    run(async () => {
      const n = await grillApi.next(projectId, true);
      setQuestion(n.question);
    });

  return { state, question, coverage, highlight, reviewIds, busy, error, answer, edit, deeper };
}
