import { describe, expect, it } from 'vitest';
import { architectures, toolProfiles } from '@go-ship/content';
import type { Project, TechState } from '@go-ship/schemas';
import { buildProjectFiles } from '../export/project-files';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { pickArchitecture } from './architecture';
import { buildPhases } from './phases';

const project = { input: { name: 'Bean There' } } as Project;
const tool = (id: string) => toolProfiles.find((t) => t.id === id)!;
const c = (id: string, text: string) => ({
  id,
  text,
  source: 'user' as const,
  status: 'confirmed' as const,
});
const bp = emptyBlueprint({
  summary: 'Coffee pickup app',
  coreFeatures: [c('f1', 'Browse the menu'), c('f2', 'Order for pickup')],
  pages: [c('p1', 'Menu'), c('p2', 'Cart')],
  uiDirection: [c('u', 'Warm coffee colors')],
  constraints: [c('k', 'Works in Arabic and English')],
  modules: [
    {
      id: 'm',
      name: 'Ordering',
      source: 'inferred',
      status: 'confirmed',
      featureIds: ['f1', 'f2'],
    },
  ],
  journeys: [
    {
      id: 'j',
      role: 'Customer',
      source: 'inferred',
      status: 'confirmed',
      steps: ['Open menu', 'Add to cart', 'Place order'].map((label, i) => ({
        id: `s${i}`,
        label,
        source: 'inferred' as const,
        status: 'confirmed' as const,
      })),
    },
  ],
});
const tech: TechState = {
  projectId: 'p',
  version: 2,
  detailLevel: 'non-technical',
  answers: [],
  pending: null,
  dynamicDone: true,
  decisions: [
    { area: 'frontend', choice: 'React + Vite', reason: 'r', scope: 'now', source: 'recommended' },
    {
      area: 'ui',
      choice: 'Tailwind CSS + shadcn/ui',
      reason: 'r',
      scope: 'now',
      source: 'recommended',
    },
    { area: 'backend', choice: 'Supabase', reason: 'r', scope: 'future', source: 'recommended' },
    { area: 'hosting', choice: 'Vercel', reason: 'r', scope: 'future', source: 'recommended' },
    {
      area: 'scalability',
      choice: 'No special scaling work',
      reason: 'r',
      scope: 'future',
      source: 'recommended',
    },
  ],
  assumptions: [],
  unresolved: [],
  confirmed: true,
};

describe('buildPhases', () => {
  it('orders foundation → journeys → features → polish, each with checks and scope limits', () => {
    const { phases, markdown } = buildPhases({
      project,
      blueprint: bp,
      tech,
      tool: tool('lovable'),
    });
    // 2 screens = a small app: 3 messages, features + polish share the last one.
    expect(phases.map((p) => p.title)).toEqual([
      'Foundation & navigation',
      'Journey: Customer',
      'States, polish & remaining features',
    ]);
    expect(phases[0]!.markdown).toContain('React + Vite + Tailwind CSS + shadcn/ui');
    expect(phases[0]!.markdown).toContain('Layout flips correctly for Arabic (RTL)');
    expect(phases[1]!.markdown).toContain('- [ ] Add to cart works');
    expect(phases[2]!.markdown).toContain('**Ordering**');
    for (const p of phases) {
      expect(p.markdown).toContain('## Done when');
      expect(p.markdown).toContain('Implement planned-for-later items: Supabase.');
      expect(p.markdown).not.toMatch(/Vercel|scaling work/); // not features
    }
    expect(phases[0]!.markdown).toContain('language switcher'); // bilingual: i18n set up first
    expect(phases[0]!.markdown).toContain('src/i18n/ar.json');
    expect(markdown).toContain('Paste one phase at a time');
  });
});

describe('journey phases', () => {
  const journey = (id: string, role: string) => ({
    id,
    role,
    source: 'inferred' as const,
    status: 'confirmed' as const,
    steps: ['Open', 'Finish'].map((label, i) => ({
      id: `${id}${i}`,
      label: `${role} ${label}`,
      source: 'inferred' as const,
      status: 'confirmed' as const,
    })),
  });
  const manyPages = Array.from({ length: 13 }, (_, i) => c(`pg${i}`, `Page ${i}`));
  const titles = (roles: string[], pages = manyPages) =>
    buildPhases({
      project,
      blueprint: { ...bp, pages, journeys: roles.map((r, i) => journey(`j${i}`, r)) },
      tech,
      tool: tool('lovable'),
    }).phases.map((p) => p.title);

  it('gives every role its own journey phase (same role = one phase)', () => {
    expect(titles(['Customer', 'Barista', 'Owner', 'customer'])).toEqual([
      'Foundation & navigation',
      'Journey: Customer',
      'Journey: Barista',
      'Journey: Owner',
      'Complete the features',
      'States, responsiveness & polish',
    ]);
  });

  it('fewer, fuller phases for smaller apps (each phase is a paid message)', () => {
    const roles = ['Customer', 'Barista', 'Owner'];
    expect(titles(roles, manyPages.slice(0, 5))).toEqual([
      'Foundation & navigation',
      'Journey: Customer & Barista & Owner',
      'States, polish & remaining features',
    ]);
    expect(titles(roles, manyPages.slice(0, 10))).toEqual([
      'Foundation & navigation',
      'Journey: Customer',
      'Journey: Barista & Owner',
      'Complete the features',
      'States, responsiveness & polish',
    ]);
  });

  it('merges extra roles into the last journey phase instead of dropping them', () => {
    const t = titles(['A', 'B', 'C', 'D', 'E']);
    expect(t).toContain('Journey: D & E');
    expect(t.filter((x) => x.startsWith('Journey'))).toHaveLength(4);
  });
});

describe('buildProjectFiles', () => {
  const files = (id: string) =>
    buildProjectFiles({
      project,
      blueprint: bp,
      tech,
      tool: tool(id),
      spec: '# spec',
      phases: '# phases',
    });

  it('writes the rules file each tool reads, plus spec and phases', () => {
    expect(files('claude-code').map((f) => f.path)).toEqual([
      'CLAUDE.md',
      'docs/spec.md',
      'docs/phases.md',
    ]);
    expect(files('codex')[0]!.path).toBe('AGENTS.md');
    expect(files('cursor')[0]!.content).toMatch(/^---\ndescription: .*\nalwaysApply: true\n---/);
    expect(files('lovable')[0]!.path).toBe('PROJECT_KNOWLEDGE.md');
  });

  it('keeps rules short and scoped: stack now, later items forbidden, RTL, spec pointer', () => {
    const rules = files('claude-code')[0]!.content;
    expect(rules).toContain('**frontend**: React + Vite');
    expect(rules).toContain('Do NOT build yet (planned for later): Supabase.');
    expect(rules).toContain('right-to-left');
    expect(rules).toContain('docs/spec.md');
    expect(rules.split('\n').length).toBeLessThan(60);
  });
});

describe('fewer credits in the coding tool', () => {
  it('phases read the whole spec first; only the polish phase may restyle earlier work', () => {
    const { phases, markdown } = buildPhases({
      project,
      blueprint: bp,
      tech,
      tool: tool('lovable'),
    });
    for (const p of phases) {
      expect(p.markdown).toContain('Read docs/spec.md first for the whole product');
    }
    const last = phases[phases.length - 1]!.markdown;
    expect(phases[0]!.markdown).not.toContain('change only what this phase needs');
    expect(phases[1]!.markdown).toContain('change only what this phase needs');
    expect(last).not.toContain('change only what this phase needs');
    expect(last).toContain('including ones built in earlier phases');
    expect(markdown).toContain('Keep one chat or session for all phases');
    expect(markdown).toContain("run Go Ship's Build Check (free, on your computer)");
  });

  it('rules files say: read the spec before each phase, keep working earlier work', () => {
    const [rules] = buildProjectFiles({
      project,
      blueprint: bp,
      tech,
      tool: tool('codex'),
      spec: '# s',
    });
    expect(rules!.content).toContain('read it before each phase');
    expect(rules!.content).toContain('Change only what the current task needs');
  });
});

describe('architecture (folder structure + code rules)', () => {
  const arch = (id: string, t: TechState | null = tech) =>
    pickArchitecture(architectures, tool(id), t);

  it('picks the structure from the confirmed stack, else the tool stack; Base44 gets none', () => {
    expect(arch('claude-code')!.id).toBe('react-vite'); // confirmed React + Vite wins
    expect(arch('claude-code', null)!.id).toBe('nextjs');
    expect(arch('codex', null)!.id).toBe('react-vite');
    expect(arch('base44', null)).toBeNull();
  });

  it('Phase 1 sets up the folders and later phases must keep them', () => {
    const { phases } = buildPhases({
      project,
      blueprint: bp,
      tech,
      tool: tool('codex'),
      architecture: arch('codex'),
    });
    expect(phases[0]!.markdown).toContain('Use exactly this folder structure:');
    expect(phases[0]!.markdown).toContain('`src/services/`');
    expect(phases[0]!.markdown).toContain('- [ ] The folders match the structure above');
    expect(phases[1]!.markdown).toContain('Break the folder structure from Phase 1');
    expect(phases[0]!.markdown).not.toContain('Break the folder structure');
  });

  it('rules files carry the structure; Replit gets replit.md and Codex its check commands', () => {
    const files = (id: string) =>
      buildProjectFiles({
        project,
        blueprint: bp,
        tech,
        tool: tool(id),
        spec: '# s',
        architecture: arch(id),
      });
    const agents = files('codex')[0]!;
    expect(agents.path).toBe('AGENTS.md');
    expect(agents.content).toContain('## Folder structure (keep to it in every phase)');
    expect(agents.content).toContain('npm run lint');
    expect(agents.content).not.toContain('Keep UI components presentational');
    expect(files('replit')[0]!.path).toBe('replit.md');
    expect(files('replit')[0]!.content).toContain('`src/data/`');
  });
});
