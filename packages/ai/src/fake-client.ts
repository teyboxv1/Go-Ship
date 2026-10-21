import type { Extraction, ExtractedItem } from '@go-ship/schemas';
import type { AiClient, ExtractInput, InterpretInput, InterpretOutput } from './types';

/**
 * Deterministic offline AI used by tests and local runs without an API key.
 * It keeps every input sentence (nothing dropped) so integrity checks are meaningful.
 */
const splitSentences = (text: string) =>
  text
    .split(/(?<=[.!?؟。])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

const userItem = (text: string, priority?: ExtractedItem['priority']): ExtractedItem => ({
  text,
  source: 'user',
  ...(priority ? { priority } : {}),
});

const PAGE_RE = /\b(page|screen|dashboard|landing|profile|settings|checkout|login|sign ?up)\b/i;
const USER_RE = /\b(users?|customers?|clients?|teams?|students?|visitors?|people|for)\b/i;
const GOAL_RE = /\b(goal|want|aim|help|so that|in order to)\b/i;

export function createFakeAiClient(): AiClient {
  return {
    model: 'fake',
    async extractBlueprint(i: ExtractInput): Promise<Extraction> {
      const sentences = splitSentences(i.ideaText);
      const out: Extraction = {
        summary: sentences.slice(0, 2).join(' '),
        goals: [],
        targetUsers: [],
        coreFeatures: [],
        pages: [],
        userFlows: [],
        constraints: [],
        assumptions: [
          {
            text: 'Backend, authentication and data are simulated in the prototype',
            source: 'inferred',
          },
        ],
        openQuestions: [
          {
            text: 'What is the single most important action a user must complete?',
            source: 'inferred',
          },
          { text: 'What visual style should the product have?', source: 'inferred' },
        ],
      };
      for (const s of sentences) {
        let matched = false;
        const buckets = [
          [GOAL_RE, out.goals],
          [USER_RE, out.targetUsers],
          [PAGE_RE, out.pages],
        ] as const;
        for (const [re, list] of buckets) {
          if (re.test(s)) {
            list.push(userItem(s));
            matched = true;
          }
        }
        if (!matched || /\b(can|should|will|must|allow|feature)\b/i.test(s)) {
          out.coreFeatures.push(userItem(s, 'must'));
        }
      }
      if (out.goals.length === 0 && sentences[0])
        out.goals.push({ text: sentences[0], source: 'inferred' });
      if (i.existing) out.constraints.push(userItem(`Existing project: ${i.existing}`));
      return out;
    },
    async interpretAnswer(i: InterpretInput): Promise<InterpretOutput> {
      const parts = i.answer
        .split(/[,\n،]+/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (i.section === 'pages-structure') {
        return { add: parts.map((p) => ({ section: 'pages' as const, item: userItem(p) })) };
      }
      if (i.section === 'navigation-journeys' && i.answer.trim()) {
        return { add: [{ section: 'userFlows', item: userItem(i.answer.trim()) }] };
      }
      if (i.section === 'interactions-rules' && i.answer.trim()) {
        return { add: [{ section: 'coreFeatures', item: userItem(i.answer.trim(), 'should') }] };
      }
      return { add: [] };
    },
  };
}
