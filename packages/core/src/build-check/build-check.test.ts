import type { ProjectSnapshot } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { architectures } from '@go-ship/content';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { sequentialIds } from '../shared/deps';
import { doneWhen } from './checklist';
import { detectRoutes, isLinked } from './routes';
import { runBuildCheck } from './run';

const snap = (
  files: Record<string, string>,
  dependencies: Record<string, string> = {},
): ProjectSnapshot => ({
  files: Object.entries(files).map(([path, content]) => ({ path, content })),
  dependencies,
  skipped: 0,
  truncated: false,
});

const phase = (title: string, checks: string[]) => ({
  title,
  markdown: `# ${title}\n\n## Done when\n${checks.map((c) => `- [ ] ${c}`).join('\n')}\n`,
});
const bp = (over = {}) =>
  emptyBlueprint({
    pages: [
      { id: 'p1', text: 'Menu', source: 'user', status: 'confirmed' },
      { id: 'p2', text: 'قائمة المشروبات', source: 'user', status: 'confirmed' },
    ],
    ...over,
  });
const run = (s: ProjectSnapshot, extra: Partial<Parameters<typeof runBuildCheck>[0]> = {}) =>
  runBuildCheck({
    projectId: 'p',
    projectName: 'Cafe',
    toolName: 'Claude Code',
    snapshot: s,
    blueprint: bp(),
    tech: null,
    design: null,
    phases: [
      phase('Foundation & navigation', [
        'Every page is reachable from the navigation',
        'No console errors',
      ]),
      phase('Complete the features', ['Order ahead works']),
    ],
    phase: 1,
    now: 't',
    ids: sequentialIds(),
    ...extra,
  });

describe('route detection', () => {
  it('reads Next.js app/pages routers, React Router and HTML pages', () => {
    const { routes, framework } = detectRoutes(
      snap(
        {
          'src/app/(shop)/menu/page.tsx': '',
          'src/app/orders/[id]/page.tsx': '',
          'pages/about.tsx': '',
          'pages/_app.tsx': '',
          'src/router.tsx':
            'createBrowserRouter([{ path: \'/rewards\', element: <R/> }]); <Route path="cart" />',
          'contact.html': '<html></html>',
        },
        { next: '15' },
      ),
    );
    expect(framework).toBe('Next.js');
    expect(routes.map((r) => r.route)).toEqual([
      '/about',
      '/cart',
      '/contact',
      '/menu',
      '/orders/:id',
      '/rewards',
    ]);
  });
});

describe('React Router apps (S5 perfume store)', () => {
  const router = `export const router = createBrowserRouter([
  { path: '/', element: <ShopLayout />, children: [
    { index: true, element: <HomePage /> },
    { path: 'account', element: <AccountPage /> },
  ] },
  { path: '/admin', element: <AdminLayout />, children: [
    { path: 'products', element: <AdminProductsPage /> },
    { path: 'orders', element: <AdminOrdersPage /> },
  ] },
]);`;
  const app = snap(
    {
      'src/router.tsx': router,
      'src/pages/HomePage.tsx': 'export default function HomePage() {}',
      'src/pages/AccountPage.tsx': 'export default function AccountPage() {}',
      'src/pages/admin/AdminProductsPage.tsx': '',
      'src/components/layout/AdminLayout.tsx':
        '<NavLink to="products">Products</NavLink><NavLink to="/admin/orders">Orders</NavLink>',
      'src/components/layout/Header.tsx':
        '<Link to="/account">Account</Link><Link to="/admin">Admin</Link>',
    },
    { react: '19', 'react-router-dom': '7' },
  );

  it('reads src/pages as screens, not routes, and joins nested paths to their parents', () => {
    expect(detectRoutes(app).routes.map((r) => r.route)).toEqual([
      '/',
      '/account',
      '/admin',
      '/admin/orders',
      '/admin/products',
    ]);
  });

  it('counts a relative link inside a nested layout', () => {
    expect(isLinked(app, '/admin/products')).toBe(true);
    expect(isLinked(app, '/admin/missing')).toBe(false);
  });

  it('reads nested JSX <Route> trees', () => {
    const jsx = snap(
      {
        'src/App.tsx':
          '<Routes><Route path="/admin" element={<Admin a={1} />}><Route path="offers" element={<Offers />} /></Route><Route path="cart" /></Routes>',
      },
      { 'react-router-dom': '7' },
    );
    expect(detectRoutes(jsx).routes.map((r) => r.route)).toEqual([
      '/admin',
      '/admin/offers',
      '/cart',
    ]);
  });
});

describe('runBuildCheck', () => {
  it('parses the phase "Done when" list', () => {
    expect(doneWhen(phase('X', ['A works', 'B works']).markdown)).toEqual(['A works', 'B works']);
  });

  it('never reports Arabic-only pages as missing (cannot match statically) and treats console errors as unclear', () => {
    const c = run(
      snap({
        'src/app/menu/page.tsx': 'export default 1',
        'src/app/layout.tsx': '<a href="/menu">Menu</a>',
      }),
    );
    expect(c.findings).toEqual([]);
    expect(c.passed).toBe(true);
    expect(c.checklist.find((x) => x.item === 'No console errors')!.status).toBe('unclear');
    expect(c.fixPrompt).toContain('Phase 1 (Foundation & navigation) is done');
  });

  it('AI settles unclear checks and adds findings, but cannot overrule a static fail', () => {
    const s = snap({ 'src/app/page.tsx': 'home' });
    const c = run(s, {
      ai: {
        checklist: [
          {
            item: 'Every page is reachable from the navigation',
            status: 'pass',
            evidence: 'looks fine',
            source: 'ai',
          },
          { item: 'No console errors', status: 'pass', evidence: 'no risky code', source: 'ai' },
        ],
        findings: [
          {
            category: 'journey',
            severity: 'major',
            title: 'Order button does nothing',
            detail: 'no handler',
            evidence: [{ path: 'src/app/page.tsx' }],
            fix: 'Wire the button to addToCart()',
          },
        ],
      },
    });
    expect(c.checklist.find((x) => x.item.startsWith('Every page'))!.status).toBe('fail');
    expect(c.checklist.find((x) => x.item === 'No console errors')).toMatchObject({
      status: 'pass',
      source: 'ai',
    });
    expect(c.findings.find((f) => f.source === 'ai')!.title).toBe('Order button does nothing');
    expect(c.stats.aiReviewed).toBe(true);
    expect(c.passed).toBe(false);
    expect(c.score).toBeLessThan(100);
  });

  it('Arabic projects must set RTL', () => {
    const arabic = bp({
      constraints: [{ id: 'c', text: 'Must support Arabic', source: 'user', status: 'confirmed' }],
    });
    const files = {
      'src/app/menu/page.tsx': 'x',
      'src/app/layout.tsx': '<html><a href="/menu">m</a></html>',
    };
    expect(run(snap(files), { blueprint: arabic }).findings.map((f) => f.title)).toContain(
      'No right-to-left (Arabic) support',
    );
    const rtl = { ...files, 'src/app/layout.tsx': '<html dir="rtl"><a href="/menu">m</a></html>' };
    expect(run(snap(rtl), { blueprint: arabic }).findings).toEqual([]);
  });

  it('checks the folder structure and flags UI files that read mock data directly', () => {
    const architecture = architectures.find((a) => a.id === 'nextjs')!;
    const nav = '<a href="/menu">m</a>';
    const good = {
      'src/app/layout.tsx': `<html>${nav}</html>`,
      'src/app/menu/page.tsx': "import { MenuList } from '@/features/menu/menu-list';",
      'src/components/card.tsx': 'export const Card = () => null;',
      'src/features/menu/menu-list.tsx': "import { useMenu } from './use-menu';",
      'src/features/menu/use-menu.ts': "import { getMenu } from '../../services/menu';",
      'src/services/menu.ts': "import { items } from '@/data/menu';",
      'src/data/menu.ts': 'export const items = [];',
    };
    expect(
      run(snap(good), { architecture }).findings.filter((f) => f.category === 'architecture'),
    ).toEqual([]);

    const bad = {
      'src/app/layout.tsx': `<html>${nav}</html>`,
      'src/app/menu/page.tsx': "import { items } from '../../data/menu';",
      'src/data/menu.ts': 'export const items = [];',
    };
    const c = run(snap(bad), {
      architecture,
      phases: [phase('Foundation & navigation', ['The folders match the structure above'])],
    });
    const titles = c.findings.map((f) => f.title);
    expect(titles).toContain('1 UI file import(s) read mock data directly');
    expect(titles).toContain('Folder structure not followed: 3 folder(s) missing');
    expect(c.findings.find((f) => f.title.startsWith('1 UI'))!.evidence[0]!.path).toBe(
      'src/app/menu/page.tsx',
    );
    expect(c.checklist[0]!.status).toBe('fail');
    expect(c.passed).toBe(false);
  });

  it('once features are built: each planned feature folder exists, shared UI is really shared', () => {
    const architecture = architectures.find((a) => a.id === 'nextjs')!;
    const spec = {
      entities: [],
      roles: [],
      screens: [],
      rules: [],
      structure: {
        features: [
          { folder: 'ordering', purpose: 'Order', screens: [] },
          { folder: 'loyalty', purpose: 'Stars', screens: [] },
        ],
        extraFolders: [],
      },
    };
    const files = {
      'src/app/layout.tsx': '<html><a href="/menu">m</a></html>',
      'src/app/menu/page.tsx': "import { Menu } from '@/features/ordering/menu';",
      'src/features/ordering/menu.tsx': "import { PriceTag } from '@/components/price-tag';",
      'src/components/price-tag.tsx': 'export const PriceTag = () => null;',
      // The tool's own UI kit and type-only imports are not layer breaks.
      'src/features/ordering/row.tsx':
        "import { Button } from '@/components/ui/button';\nimport type { Item } from '@/data/menu';",
      'src/components/ui/button.tsx': 'export const Button = () => null;',
      'src/services/menu.ts': '',
      'src/data/menu.ts': '',
    };
    const c = run(snap(files), {
      architecture,
      spec,
      phases: [phase('Complete the features', ['Order ahead works'])],
    });
    const arch = c.findings.filter((f) => f.category === 'architecture');
    expect(arch.map((f) => f.title)).toEqual([
      '1 feature folder(s) from the plan not found',
      '1 shared component(s) used by one feature only',
    ]);
    expect(arch[1]!.evidence[0]).toMatchObject({
      path: 'src/components/price-tag.tsx',
      excerpt: 'only used by features/ordering',
    });
    expect(arch.every((f) => f.severity === 'minor')).toBe(true);
  });

  describe('mobile checks', () => {
    const nav = '<html><a href="/menu">m</a></html>';
    const check = (files: Record<string, string>) =>
      run(snap({ 'src/app/layout.tsx': nav, ...files }), {
        phases: [
          phase('Foundation & navigation', [
            'Checked at 360px, 768px and desktop width: nothing cut off',
          ]),
        ],
      });
    const titles = (c: ReturnType<typeof check>) =>
      c.findings.filter((f) => f.category === 'responsive').map((f) => `${f.severity}: ${f.title}`);

    it('passes a phone-ready layout, and desktop-only fixed widths are fine', () => {
      const c = check({
        'src/app/menu/page.tsx':
          '<main className="min-h-dvh grid md:grid-cols-2 md:w-[720px]">x</main>',
        'src/components/a.tsx': '<div className="min-h-screen">x</div>',
      });
      expect(titles(c)).toEqual([]);
      expect(c.checklist[0]!.status).toBe('pass');
    });

    it('fails fixed widths wider than a phone and a missing viewport; flags tables and 100vh', () => {
      const c = check({
        'index.html': '<html><head><title>x</title></head></html>',
        'src/app/menu/page.tsx':
          '<main className="h-screen md:flex"><div className="w-[600px]">x</div><table><tr><td>1</td></tr></table></main>',
        'src/styles.css': '.panel { width: 520px; }',
      });
      expect(titles(c)).toEqual([
        'major: 2 fixed width(s) wider than a phone screen',
        'major: Viewport meta tag missing',
        'minor: 1 table(s) with no phone layout',
        'minor: 1 full-height style(s) use 100vh',
      ]);
      expect(c.checklist[0]!.status).toBe('fail');
      expect(c.passed).toBe(false);
    });

    it('fails a project with no responsive styles at all', () => {
      const c = check({ 'src/app/menu/page.tsx': '<main>x</main>', 'src/components/a.tsx': '' });
      expect(titles(c)).toEqual(['major: No responsive styles found']);
      expect(c.checklist[0]!.status).toBe('fail');
    });
  });
});
