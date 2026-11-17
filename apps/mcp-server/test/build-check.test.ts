import { forUser, checkBuild, signIn } from '@go-ship/services';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine, type Call } from './client';

const IDEA =
  'An app for my coffee shop: customers browse the menu, order for pickup and earn loyalty stars. Warm coffee colors.';

/** Idea → Grill Up → Tech Stack → prompt with phases. Returns project id, pages and design. */
async function planned(call: Call) {
  const id = await startAndRefine(call, IDEA);
  await grillUntil(call, id);
  // The offline AI proposes no pages; add them like a user editing the Live Blueprint would.
  const edit = await call('edit_blueprint', {
    projectId: id,
    patch: {
      add: ['Menu', 'Rewards', 'Order history'].map((text) => ({
        section: 'pages',
        item: { text, source: 'user' },
      })),
    },
  });
  if (edit.isError) throw new Error(edit.text);
  await call('continue_to_tech_stack', { projectId: id, acknowledge: true });
  for (const [q, v] of [
    ['maturity', 'prototype'],
    ['scale', 'lt100'],
    ['budget', 'free'],
    ['tool', 'claude-code'],
    ['preferences', 'recommend'],
  ])
    await call('tech_answer', { projectId: id, questionId: q, value: v });
  await call('tech_continue', { projectId: id });
  await call('tech_accept', { projectId: id });
  const { prompt } = (await call('generate_prompt', { projectId: id })).data;
  const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
  const design = (await call('design_options', { projectId: id })).data.current;
  const pages: string[] = bp.pages
    .filter((p: any) => p.status === 'confirmed')
    .map((p: any) => p.text.replace(/\*\*/g, '').split(/[—:(]/)[0].trim());
  return { id, prompt, pages, design };
}

const slugOf = (page: string) =>
  page
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'page';

/** Writes a small Next.js project; options decide what is wrong with it. */
function writeProject(o: {
  pages: string[];
  design: any;
  omit?: string;
  badColor?: boolean;
  fonts?: boolean;
  backend?: boolean;
  states?: boolean;
}) {
  const root = mkdtempSync(join(tmpdir(), 'gs-build-'));
  const w = (p: string, c: string) => {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), c);
  };
  const deps: Record<string, string> = { next: '15.0.0', react: '19.0.0', tailwindcss: '4.0.0' };
  if (o.backend) Object.assign(deps, { prisma: '5.0.0', stripe: '14.0.0' });
  w('package.json', JSON.stringify({ name: 'coffee', dependencies: deps }));
  const fonts = o.fonts
    ? `import { ${o.design.fonts.heading.replace(/ /g, '_')}, ${o.design.fonts.body.replace(/ /g, '_')} } from 'next/font/google';`
    : '';
  w(
    'src/app/globals.css',
    `:root { --primary: ${o.design.palette.primary}; --background: ${o.design.palette.background}; }`,
  );
  const routes = o.pages.filter((p) => p !== o.omit).map((p) => ({ page: p, slug: slugOf(p) }));
  w(
    'src/app/layout.tsx',
    `${fonts}\nimport Link from 'next/link';\nexport default function Layout({ children }) {\n  return <html><body><nav className="flex md:gap-4">${routes.map((r) => `<Link href="/${r.slug}">${r.page}</Link>`).join('')}</nav>{children}</body></html>;\n}\n`,
  );
  w(
    'src/app/page.tsx',
    `export default function Home() {\n  return <main style={{ color: '${o.badColor ? '#FF00AA' : o.design.palette.foreground}' }}>Welcome</main>;\n}\n`,
  );
  for (const r of routes) {
    const body = o.states
      ? `const { data, isLoading, error } = useMenu();\n  if (isLoading) return <Skeleton />;\n  if (error) return <p>Could not load. <button>Retry</button></p>;\n  if (!data.length) return <p>No items yet</p>;\n  return <ul>{data.map((i) => <li key={i.id}>{i.name}</li>)}</ul>;`
      : `const data = useMenu();\n  return <ul>{data.map((i) => <li key={i.id}>{i.name}</li>)}</ul>;`;
    w(
      `src/app/${r.slug}/page.tsx`,
      `import { useMenu } from '@/services/menu';\nexport default function ${r.slug.replace(/-/g, '')}Page() {\n  ${body}\n}\n`,
    );
  }
  // The folder structure from Phase 1: shared UI, a feature, services and mock data.
  w('src/components/card.tsx', 'export const Card = ({ children }) => <div>{children}</div>;\n');
  w('src/features/menu/menu-item.tsx', 'export const MenuItem = ({ name }) => <li>{name}</li>;\n');
  w('src/data/menu.ts', 'export const items = [{ id: 1, name: "Latte" }];\n');
  w(
    'src/services/menu.ts',
    "import { items } from '@/data/menu';\nexport const useMenu = () => items;\n",
  );
  return root;
}

describe('Build-check loop (check_build)', () => {
  it('Phase 1: finds missing pages, off-palette colors, missing fonts and backend code, with file evidence and a fix prompt', async () => {
    const { call } = await connectTestClient();
    const { id, pages, design } = await planned(call);
    expect(pages.length).toBeGreaterThan(1);
    const root = writeProject({
      pages,
      design,
      omit: pages[1],
      badColor: true,
      fonts: false,
      backend: true,
    });
    const r = await call('check_build', { projectId: id, projectRoot: root });
    expect(r.isError, r.text).toBe(false);
    const { check } = r.data;
    expect(check.phase).toBe(1);
    expect(check.passed).toBe(false);
    const titles = check.findings.map((f: any) => f.title);
    expect(titles).toContain(`Page missing: ${pages[1]}`);
    expect(titles.some((t: string) => /outside the design system/.test(t))).toBe(true);
    expect(titles.some((t: string) => /not loaded/.test(t))).toBe(true);
    expect(titles).toContain('Out of scope for now: prisma (database)');
    expect(titles).toContain('Out of scope for now: stripe (payments)');
    const color = check.findings.find((f: any) => /outside the design system/.test(f.title));
    expect(color.evidence[0]).toMatchObject({ path: 'src/app/page.tsx', line: 2 });
    expect(color.fix).toMatch(/#FF00AA → `\w+`/);
    expect(check.checklist.find((c: any) => /reachable/.test(c.item)).status).toBe('fail');
    expect(check.fixPrompt).toMatch(/^# Fix pass — Phase 1 of \d+: Foundation & navigation/);
    expect(check.fixPrompt).toContain('`src/app/page.tsx:2`');
    expect(check.fixPrompt).toContain('## Do not change');
    expect(r.data.next).toMatch(/Paste check.fixPrompt/);
    rmSync(root, { recursive: true });
  });

  it('a fixed Phase 1 passes, hands over Phase 2, and the next check defaults to Phase 2', async () => {
    const { call } = await connectTestClient();
    const { id, pages, design, prompt } = await planned(call);
    const root = writeProject({ pages, design, fonts: true });
    const { check } = (await call('check_build', { projectId: id, projectRoot: root })).data;
    expect(check.findings.filter((f: any) => f.severity !== 'minor')).toEqual([]);
    expect(check.passed).toBe(true);
    expect(check.fixPrompt).toContain(prompt.phases[1].markdown);
    const again = (await call('check_build', { projectId: id, projectRoot: root })).data.check;
    expect(again.phase).toBe(2);
    const history = (await call('list_build_checks', { projectId: id })).data;
    expect(history.checks).toHaveLength(2);
    expect(history.lastPassedPhase).toBe(1);
  });

  it('polish phase: data screens without loading/empty/error states are flagged; adding them clears it', async () => {
    const { call } = await connectTestClient();
    const { id, pages, design, prompt } = await planned(call);
    const last = prompt.phases.length;
    const bad = writeProject({ pages, design, fonts: true });
    const c1 = (await call('check_build', { projectId: id, projectRoot: bad, phase: last })).data
      .check;
    const states = c1.findings.filter((f: any) => f.category === 'state');
    expect(states.length).toBeGreaterThan(0);
    expect(states[0].title).toMatch(/^Missing loading, empty, error state/);
    expect(c1.checklist.find((c: any) => /loading, empty and error/.test(c.item)).status).toBe(
      'fail',
    );
    const good = writeProject({ pages, design, fonts: true, states: true });
    const c2 = (await call('check_build', { projectId: id, projectRoot: good, phase: last })).data
      .check;
    expect(c2.findings.filter((f: any) => f.category === 'state')).toEqual([]);
  });

  it('guards: no prompt yet, bad paths, and never from the web (signed-in users)', async () => {
    const { call, ctx } = await connectTestClient();
    const fresh = (await call('start_project', { text: 'A tea shop site' })).data.project.id;
    expect((await call('check_build', { projectId: fresh, projectRoot: tmpdir() })).text).toMatch(
      /INVALID_STATE: Generate the build prompt first/,
    );
    const { id } = await planned(call);
    expect(
      (await call('check_build', { projectId: id, projectRoot: 'relative/folder' })).text,
    ).toMatch(/VALIDATION: Use the full \(absolute\) path/);
    expect(
      (await call('check_build', { projectId: id, projectRoot: '/no/such/folder' })).text,
    ).toMatch(/VALIDATION: No project folder/);
    const web = forUser(ctx, signIn(ctx, { email: 'web@x.com', name: 'Web' }).user.id);
    await expect(checkBuild(web, { projectId: id, projectRoot: tmpdir() })).rejects.toThrow(
      /MCP server/,
    );
  });
});
