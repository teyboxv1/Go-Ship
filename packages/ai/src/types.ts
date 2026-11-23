import type {
  AiQuestion,
  Blueprint,
  BlueprintSection,
  BuildSpecAiOutput,
  ContractDraftAiOutput,
  Expertise,
  ExtractedItem,
  Extraction,
  Language,
  Question,
  StructureProposal,
  UserProjectType,
} from '@go-ship/schemas';

export interface ExtractInput {
  name: string;
  ideaText: string;
  projectType: string;
  expertise: string;
  existing?: string;
  urls: string[];
  inspiration?: string;
}

export interface AnalyzeInput {
  language: Language;
  projectName: string;
  projectType: string;
  typeSource: string;
  messages: string[];
  references: { label: string; text: string }[];
  images: { name: string; mime: string; base64: string }[];
  confirmed: string[];
}

export interface AnalyzeOutput {
  acknowledgment: string;
  projectName: string;
  suggestedProjectType: UserProjectType;
  expertise: Expertise;
  extraction: Extraction;
  conflicts: string[];
}

export interface InterpretInput {
  section: string;
  /** Blueprint section to add to; null = add nothing. */
  mapsTo: BlueprintSection | null;
  question: string;
  answer: string;
  blueprint: Blueprint;
}

export interface InterpretOutput {
  add: { section: BlueprintSection; item: ExtractedItem }[];
  /** Existing items this answer makes more specific: same id, merged text. */
  refine: { itemId: string; text: string }[];
  conflicts: string[];
}

export interface TailorInput {
  question: Question;
  expertise: string;
  blueprint: Blueprint;
}

export interface TailorOutput {
  text: string;
  recommended: { value: string; reason: string };
}

export interface GrillRoundInput {
  language: Language;
  expertise: Expertise;
  projectType: string;
  blueprint: Blueprint;
  conversation: string;
  history: { question: string; answer: string }[];
  thinSections: string[];
  round: number;
  maxQuestions: number;
  /** critical = cover the five topics; advanced = optional extra details. */
  phase: 'critical' | 'advanced';
  /** Status per critical topic, e.g. { purpose: "covered", targetUsers: "partial" }. */
  topics: Record<string, string>;
}

export interface TechQuestionInput {
  language: Language;
  level: Expertise;
  /** Short product description: summary, users, features. */
  product: string;
  answers: { question: string; answer: string }[];
  candidates: string[];
}

export interface TechQuestionOutput {
  topic: string;
  title: string;
  text: string;
  whyAsking: string;
  answerType: 'single' | 'multi' | 'text';
  options: { value: string; label: string }[];
  recommended: string | null;
}

export type FollowUpKind = 'bug' | 'change' | 'feature';

export interface FollowUpInput {
  language: Language;
  /** Target AI coding tool name. */
  tool: string;
  /** The user's words, verbatim. */
  feedback: string;
  /** User-chosen kind, or 'auto' to let the AI decide. */
  kind: FollowUpKind | 'auto';
  /** Relevant Product + Technical Blueprint context. */
  context: string;
  /** Titles of earlier follow-ups, oldest first. */
  history: string[];
}

export interface FollowUpOutput {
  kind: FollowUpKind;
  title: string;
  /** Ready-to-paste follow-up prompt (markdown). */
  prompt: string;
  /** A new feature this request adds to the product, to keep the Blueprint in sync; null otherwise. */
  addsFeature: string | null;
}

export interface BuildSpecInput {
  language: Language;
  tool: string;
  projectName: string;
  summary: string;
  users: string[];
  bilingual: boolean;
  /** "Section: feature" lines. */
  features: string[];
  pages: string[];
  journeys: string[];
  /** How things work (e.g. guest checkout); roles and rules must agree with these. */
  flows?: string[];
  decisions: string[];
  constraints: string[];
  later: string[];
  /** Base folder structure as Markdown (empty = the tool has its own structure). */
  structure: string;
}

/** Phase 2: facts for drafting the Backend Contract (compact lines, names chosen by code). */
export interface ContractDraftInput {
  language: Language;
  tool: string;
  /** `Supabase (managed Postgres)` or `your own API + Postgres`. */
  target: string;
  projectName: string;
  summary: string;
  entities: string[];
  roles: string[];
  rules: string[];
  actions: string[];
  journeys: string[];
  /** e.g. `money: high, concurrency: high, identity: low`. */
  capabilities: string;
  guestAllowed: boolean;
  /** A second try: the checks the first draft failed, and that draft (JSON). */
  repair?: { failed: string[]; previous: string };
}

export interface ReviewBuildInput {
  language: Language;
  tool: string;
  phase: number;
  phaseTitle: string;
  /** "Done when" items the static scan could not settle. */
  checks: string[];
  requirements: string[];
  staticFindings: string[];
  /** Most relevant source files (already size-limited). */
  files: { path: string; content: string }[];
}

export interface ReviewBuildOutput {
  checklist: { item: string; status: 'pass' | 'fail' | 'unclear'; evidence: string }[];
  findings: {
    category: 'page' | 'journey' | 'feature' | 'state' | 'design' | 'rtl' | 'scope' | 'checklist';
    severity: 'blocker' | 'major' | 'minor';
    title: string;
    detail: string;
    path: string;
    fix: string;
  }[];
}

export interface ProposeStructureInput {
  language: Language;
  blueprint: Blueprint;
  /** User's change request from the structure question (may be empty). */
  notes: string;
}

export interface GrillRoundOutput {
  questions: AiQuestion[];
  done: boolean;
  understanding: string;
}

/** The only way the rest of the system talks to an LLM. */
export interface AiClient {
  readonly model: string;
  /** False for the offline fake: Grill Up then falls back to the question bank. */
  readonly canInterview: boolean;
  extractBlueprint(input: ExtractInput): Promise<Extraction>;
  analyzeInput(input: AnalyzeInput): Promise<AnalyzeOutput>;
  interpretAnswer(input: InterpretInput): Promise<InterpretOutput>;
  tailorQuestion(input: TailorInput): Promise<TailorOutput>;
  grillRound(input: GrillRoundInput): Promise<GrillRoundOutput>;
  /** Proposes modules (feature groups) and user journeys from the Blueprint (FR-07/08). */
  proposeStructure(input: ProposeStructureInput): Promise<StructureProposal>;
  /** Writes one optional Tech Grill question; null = use the content template (FR-03). */
  techQuestion(input: TechQuestionInput): Promise<TechQuestionOutput | null>;
  /** Writes a targeted follow-up prompt after the first build (iteration loop). */
  followUp(input: FollowUpInput): Promise<FollowUpOutput>;
  /** Step B: data model, roles, screens and business rules for the prompt. */
  buildSpec(input: BuildSpecInput): Promise<BuildSpecAiOutput>;
  /** Phase 2: the judgment parts of the Backend Contract (operations, invariants, states). */
  contractDraft(input: ContractDraftInput): Promise<ContractDraftAiOutput>;
  /** Build check: judge the phase checks the static scan could not prove. */
  reviewBuild(input: ReviewBuildInput): Promise<ReviewBuildOutput>;
}

export class AiError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'AiError';
  }
}
