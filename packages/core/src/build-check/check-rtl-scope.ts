import type { CheckContext, Draft } from './context';
import { laterFeatures } from '../prompt/tech-text';
import { codeFiles, findAll } from './text';

const RTL =
  /dir\s*[=:]\s*\{?\s*["'`]?(rtl|auto)|dir=\{|\.dir\s*=|\brtl:|\[dir=["']?rtl|:dir\(rtl\)|\b(ms|me|ps|pe|start|end)-\d|margin-inline|padding-inline|inset-inline/;
const PHYSICAL = /\b(ml|mr|pl|pr|left|right)-\d|\btext-(left|right)\b/;

/** Arabic projects must flip right-to-left (Phase 1 check). */
export function checkRtl(ctx: CheckContext): { findings: Draft[]; ok: boolean | null } {
  if (!ctx.traits.rtl) return { findings: [], ok: null };
  const files = codeFiles(ctx.snapshot).concat(
    ctx.snapshot.files.filter((f) => /\.(css|scss)$/.test(f.path)),
  );
  const has = files.some((f) => RTL.test(f.content));
  if (!has) {
    return {
      ok: false,
      findings: [
        {
          category: 'rtl',
          severity: 'major',
          title: 'No right-to-left (Arabic) support',
          detail:
            'The project needs Arabic, but nothing sets the page direction or uses logical spacing.',
          evidence: [],
          fix: 'Set `dir="rtl"` and `lang="ar"` on <html> when the language is Arabic, and use logical spacing (`ms-`/`me-`/`ps-`/`pe-`, `start`/`end`) instead of left/right so layouts flip.',
        },
      ],
    };
  }
  const physical = findAll(files, PHYSICAL, 100);
  return {
    ok: true,
    findings:
      physical.length > 15
        ? [
            {
              category: 'rtl',
              severity: 'minor',
              title: `${physical.length} left/right spacing classes will not flip in Arabic`,
              detail: 'Physical spacing (ml-, pr-, left-, text-left) stays the same in RTL.',
              evidence: physical
                .slice(0, 4)
                .map(({ path, line, excerpt }) => ({ path, line, excerpt })),
              fix: 'Replace ml-/mr-/pl-/pr-/left-/right-/text-left with logical ms-/me-/ps-/pe-/start-/end-/text-start.',
            },
          ]
        : [],
  };
}

/** Packages that mean real backend work — out of scope for a frontend prototype unless the Tech Stack chose them now. */
const OUT_OF_SCOPE: { area: string; names: RegExp }[] = [
  {
    area: 'database',
    names:
      /^(prisma|@prisma\/client|mongoose|mongodb|pg|mysql2|drizzle-orm|sequelize|typeorm|better-sqlite3|@neondatabase\/serverless|@planetscale\/database)$/,
  },
  {
    area: 'backend service',
    names:
      /^(firebase|firebase-admin|@supabase\/supabase-js|@supabase\/ssr|appwrite|@aws-sdk\/.+)$/,
  },
  {
    area: 'authentication',
    names: /^(next-auth|@auth\/.+|@clerk\/.+|lucia|passport|@kinde-oss\/.+)$/,
  },
  { area: 'payments', names: /^(stripe|@stripe\/.+|@paypal\/.+|@lemonsqueezy\/.+)$/ },
  { area: 'server', names: /^(express|fastify|koa|@nestjs\/core|hono)$/ },
];

export function checkScope(ctx: CheckContext): Draft[] {
  if (ctx.backendPlanned) return [];
  const now = (ctx.tech?.decisions ?? [])
    .filter((d) => d.scope === 'now')
    .map((d) => d.choice.toLowerCase())
    .join(' ');
  const later = laterFeatures(ctx.tech).map((d) => d.choice);
  const hits = Object.keys(ctx.snapshot.dependencies).flatMap((dep) => {
    const area = OUT_OF_SCOPE.find((o) => o.names.test(dep))?.area;
    const vendor = dep.replace(/^@/, '').split(/[/-]/)[0]!;
    return area && !now.includes(vendor) ? [{ dep, area }] : [];
  });
  return hits.map(({ dep, area }) => ({
    category: 'scope',
    severity: 'major',
    title: `Out of scope for now: ${dep} (${area})`,
    detail: `The plan builds a frontend prototype first; real ${area} is not part of this build yet${later.length ? ` (planned for later: ${later.join('; ')})` : ''}.`,
    evidence: [{ path: 'package.json', excerpt: dep }],
    fix: `Remove \`${dep}\` and simulate the ${area} with typed mock services in \`src/services/*\`. Keep the same function names so the real ${area} can replace the mocks later.`,
  }));
}
