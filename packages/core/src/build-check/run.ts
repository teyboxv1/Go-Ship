import type {
  Architecture,
  Blueprint,
  BuildSpecContent,
  BuildCheck,
  ChecklistResult,
  DesignSystem,
  Finding,
  ProjectSnapshot,
  TechState,
} from '@go-ship/schemas';
import { projectTraits } from '../prompt/rules';
import type { IdGenerator } from '../shared/deps';
import { checkArchitecture } from './check-architecture';
import { checkDesign } from './check-design';
import { checkRequirements } from './check-features';
import { checkPages } from './check-pages';
import { checkResponsive } from './check-responsive';
import { checkRtl, checkScope } from './check-rtl-scope';
import { checkStates } from './check-states';
import { evaluateChecklist } from './checklist';
import { phaseKind, reached, type CheckContext, type Draft } from './context';
import { buildFixPrompt } from './fix-prompt';
import { detectRoutes } from './routes';
import { codeVocabulary } from './text';

export interface BuildCheckInput {
  projectId: string;
  projectName: string;
  toolName: string;
  snapshot: ProjectSnapshot;
  blueprint: Blueprint;
  tech: TechState | null;
  design: DesignSystem | null;
  phases: { title: string; markdown: string }[];
  spec?: BuildSpecContent | null;
  /** Folder structure from the prompt; checked from Phase 1 on. */
  architecture?: Architecture | null;
  /** A real backend is planned (Phase 2): backend packages are expected, not out of scope. */
  backendPlanned?: boolean;
  phase: number;
  /** Results of an AI review of the code (optional): they settle checks the scan could not. */
  ai?: { checklist: ChecklistResult[]; findings: Draft[] } | null;
  now: string;
  ids: IdGenerator;
}

const WEIGHT = { blocker: 25, major: 8, minor: 2 } as const;

/** Static checks of a phase (+ optional AI verdicts) → findings, checklist, score and the next prompt. */
export function runBuildCheck(i: BuildCheckInput): BuildCheck {
  const p = i.phases[i.phase - 1]!;
  const { framework, routes } = detectRoutes(i.snapshot);
  const ctx: CheckContext = {
    snapshot: i.snapshot,
    blueprint: i.blueprint,
    tech: i.tech,
    design: i.design,
    phase: {
      number: i.phase,
      total: i.phases.length,
      title: p.title,
      kind: phaseKind(p.title),
      markdown: p.markdown,
    },
    routes,
    vocab: codeVocabulary(i.snapshot),
    traits: projectTraits(i.blueprint),
    spec: i.spec ?? null,
    architecture: i.architecture ?? null,
    backendPlanned: i.backendPlanned ?? false,
  };
  const pages = checkPages(ctx);
  const design = checkDesign(ctx);
  const rtl = checkRtl(ctx);
  const polish = reached(ctx.phase, 'polish');
  const states = polish ? checkStates(ctx) : { findings: [], viewsChecked: 0, viewsMissing: 0 };
  const reqs = checkRequirements(ctx);
  const arch = checkArchitecture(ctx);
  const responsive = checkResponsive(ctx);

  let checklist = evaluateChecklist(ctx, {
    missingPages: pages.missing,
    unlinked: pages.unlinked,
    rtlOk: rtl.ok,
    designOk: design.ok,
    states,
    responsive: {
      found: responsive.found,
      blocked: responsive.findings.some((f) => f.severity === 'major'),
    },
    missingFolders: arch.missingFolders,
    requirements: reqs.requirements,
  });
  const drafts: (Draft & { source: Finding['source'] })[] = [
    ...[
      ...pages.findings,
      ...design.findings,
      ...rtl.findings,
      ...checkScope(ctx),
      ...states.findings,
      ...reqs.findings,
      ...arch.findings,
      ...responsive.findings,
    ].map((d) => ({ ...d, source: 'static' as const })),
  ];
  if (i.ai) {
    // AI settles what the scan could not prove; it never overrides a static fail.
    checklist = checklist.map((c) => {
      const v = i.ai!.checklist.find((a) => a.item === c.item);
      return v && c.status !== 'fail' ? { ...v, source: 'ai' as const } : c;
    });
    const cleared = new Set(
      i.ai.checklist.filter((a) => a.status === 'pass').map((a) => a.item.toLowerCase()),
    );
    for (let n = drafts.length - 1; n >= 0; n--) {
      const d = drafts[n]!;
      if (
        (d.category === 'feature' || d.category === 'journey') &&
        [...cleared].some((c) => c.includes(d.title.replace(/^Not built yet: /, '').toLowerCase()))
      )
        drafts.splice(n, 1);
    }
    drafts.push(...i.ai.findings.map((d) => ({ ...d, source: 'ai' as const })));
  }
  for (const c of checklist.filter((x) => x.status === 'fail')) {
    if (!drafts.some((d) => d.title.toLowerCase().includes(c.item.toLowerCase().slice(0, 24)))) {
      if (/reachable|loading, empty|design tokens|rtl|arabic|folders match|360px/i.test(c.item))
        continue; // already covered by a finding
      drafts.push({
        category: 'checklist',
        severity: 'major',
        title: `Check failed: ${c.item}`,
        detail: c.evidence,
        evidence: [],
        fix: `Make this true: ${c.item}.`,
        source: c.source,
      });
    }
  }
  const findings: Finding[] = drafts.map((d) => ({ ...d, id: i.ids.next('fnd') }));
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + WEIGHT[f.severity], 0));
  const passed =
    !findings.some((f) => f.severity !== 'minor') && !checklist.some((c) => c.status === 'fail');
  const counts = (['blocker', 'major', 'minor'] as const)
    .map((s) => [s, findings.filter((f) => f.severity === s).length] as const)
    .filter(([, n]) => n);
  const unclear = checklist.filter((c) => c.status === 'unclear').length;
  return {
    id: i.ids.next('bc'),
    projectId: i.projectId,
    phase: i.phase,
    phaseTitle: p.title,
    totalPhases: i.phases.length,
    createdAt: i.now,
    stats: {
      files: i.snapshot.files.length,
      skipped: i.snapshot.skipped,
      truncated: i.snapshot.truncated,
      routes: routes.map((r) => r.route),
      framework,
      aiReviewed: !!i.ai,
    },
    checklist,
    findings,
    score,
    passed,
    summary: passed
      ? `Phase ${i.phase} passes${unclear ? ` — ${unclear} check(s) need a quick look in the running app` : ''}.`
      : `Phase ${i.phase} needs fixes: ${counts.map(([s, n]) => `${n} ${s}`).join(', ')}.`,
    fixPrompt: buildFixPrompt({
      projectName: i.projectName,
      toolName: i.toolName,
      phase: i.phase,
      total: i.phases.length,
      phaseTitle: p.title,
      findings,
      checklist,
      nextPhaseMarkdown: i.phases[i.phase]?.markdown ?? null,
      passed,
      backendPlanned: i.backendPlanned ?? false,
    }),
  };
}
