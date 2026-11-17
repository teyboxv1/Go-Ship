import { fakeBuildSpec } from './fake-build-spec';
import { fakeContractDraft } from './fake-contract-draft';
import type { Extraction, ExtractedItem } from '@go-ship/schemas';
import type {
  AiClient,
  AnalyzeInput,
  AnalyzeOutput,
  ExtractInput,
  InterpretInput,
  InterpretOutput,
  FollowUpInput,
  FollowUpOutput,
  ProposeStructureInput,
  TailorInput,
  TailorOutput,
} from './types';
import { fakeFollowUp } from './fake-follow-up';
import { fakeStructure } from './fake-structure';

/**
 * Deterministic offline AI used by tests and local runs without an API key.
 * It keeps every input sentence (nothing dropped) so integrity checks are meaningful.
 */
const splitSentences = (text: string) =>
  text
    .split(/(?<=[.!?؟。])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => s.replace(/[^\p{L}\p{N}]/gu, '').length > 2);

const userItem = (text: string, priority?: ExtractedItem['priority']): ExtractedItem => ({
  text,
  source: 'user',
  ...(priority ? { priority } : {}),
});

const PAGE_RE = /\b(page|screen|dashboard|landing|profile|settings|checkout|login|sign ?up)\b/i;
const USER_RE = /\b(users?|customers?|clients?|teams?|students?|visitors?|people|for)\b/i;
const UI_RE =
  /\b(look|feel|colou?rs?|style|design|theme|dark mode|minimal|clean|warm|font)\b|ألوان|تصميم|شكل/i;
const GOAL_RE = /\b(goal|want|aim|help|so that|in order to)\b/i;

export function createFakeAiClient(): AiClient {
  const client: AiClient = {
    model: 'fake',
    canInterview: false,
    async analyzeInput(i: AnalyzeInput): Promise<AnalyzeOutput> {
      // Links are references, not requirements: keep them out of the extracted items.
      const all = i.messages
        .map((m) => m.replace(/https?:\/\/\S+/g, '').replace(/\b(like|see|e\.g\.)\s*$/gim, ''))
        .join('\n');
      const extraction = await client.extractBlueprint({
        name: i.projectName,
        ideaText: all,
        projectType: i.projectType,
        expertise: 'non-technical',
        urls: [],
      });
      const app =
        /\b(app|application|login|sign ?in|account|order|book|dashboard|admin|manage)\b|تطبيق|حساب|طلب|حجز|لوحة/i.test(
          all,
        );
      const core = all
        .trim()
        .replace(
          /^(i|we)\s+(want|need|would like)\s+(to\s+(build|make|create)\s+)?(a|an|the)?\s*/i,
          '',
        );
      const name =
        i.projectName ||
        core
          .split(/[\s:,.]+/)
          .filter(Boolean)
          .slice(0, 4)
          .join(' ') ||
        'New project';
      const topic = (i.messages.at(-1) ?? '')
        .trim()
        .split(/[.!?؟\n]/u)[0]!
        .slice(0, 120);
      const acknowledgment =
        i.language === 'ar'
          ? `فهمت أنك تريد بناء: «${topic}». يمكننا الآن تطوير الفكرة معًا، أو يمكنك إضافة تفاصيل أكثر.`
          : `I understand you want to build: “${topic}”. We can refine the idea together now, or you can add more details.`;
      return {
        acknowledgment,
        projectName: name,
        suggestedProjectType: app ? 'web-application' : 'website',
        expertise: 'non-technical',
        extraction,
        conflicts: [],
      };
    },
    async grillRound() {
      return { questions: [], done: true, understanding: '' }; // fake cannot interview → bank fallback
    },
    async buildSpec(i) {
      return fakeBuildSpec(i);
    },
    async contractDraft(i) {
      return fakeContractDraft(i);
    },
    async reviewBuild() {
      return { checklist: [], findings: [] }; // offline: the static scan is all there is
    },
    async followUp(i: FollowUpInput): Promise<FollowUpOutput> {
      return fakeFollowUp(i);
    },
    async techQuestion() {
      return null; // offline: Go Ship uses its content templates
    },
    async proposeStructure(i: ProposeStructureInput) {
      return fakeStructure(i.blueprint, i.language);
    },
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
        uiDirection: [],
        assumptions: [
          {
            text: 'The first version is a clickable demo: sign-in, saving and payments are simulated, not real',
            source: 'inferred',
          },
        ],
        openQuestions: [
          {
            text: 'What is the single most important action a user must complete?',
            source: 'inferred',
          },
        ],
      };
      for (const s of sentences) {
        if (UI_RE.test(s)) {
          out.uiDirection.push(userItem(s)); // look & feel goes to UI/UX direction only
          continue;
        }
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
      const conflicts = detectConflicts(i);
      const answer = i.answer.trim();
      if (!i.mapsTo || !answer) return { add: [], refine: [], conflicts };
      // Lists (pages, roles) become one item each; everything else one item.
      const parts =
        i.mapsTo === 'pages' || i.mapsTo === 'targetUsers'
          ? answer
              .split(/[,\n،]+/)
              .map((p) => p.trim())
              .filter(Boolean)
          : [answer];
      const priority = i.mapsTo === 'coreFeatures' ? ('should' as const) : undefined;
      return {
        add: parts.map((p) => ({ section: i.mapsTo!, item: userItem(p, priority) })),
        refine: [],
        conflicts,
      };
    },
    async tailorQuestion(i: TailorInput): Promise<TailorOutput> {
      return { text: i.question.text, recommended: i.question.recommended };
    },
  };
  return client;
}

/** Tiny keyword rule so the challenge flow is testable offline: "no login" vs. accounts/sign-in. */
function detectConflicts(i: InterpretInput): string[] {
  const bpText = JSON.stringify(i.blueprint).toLowerCase();
  const noLogin = /no (login|log-in|sign[- ]?up|account)|without (login|an account)/.test(bpText);
  const wantsLogin =
    /\b(login|log in|sign[- ]?(in|up)|accounts?)\b/i.test(i.answer) && !/\bno\b/i.test(i.answer);
  return noLogin && wantsLogin
    ? ['The idea says there is no login, but this answer relies on accounts or signing in.']
    : [];
}
