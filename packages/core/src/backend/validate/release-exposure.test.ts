import { backendContent, findToolProfile } from '@go-ship/content';
import type { BackendContractContent, ContractTarget } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample, packOf } from '../test-compile';
import { typedSample } from '../test-fixtures-typed';
import { grove, workflow } from '../test-fixtures-unfamiliar';
import { readContractContent } from '../versions';
import { contractBlocked, operationBlocks, validateContract } from './index';

/*
 * C3-D2 release gate (plan §9.6): workflow and grove unblock as contracts, so Go Ship now writes
 * their packs. Every operation stays held, so the packs must expose nothing: no operation, route,
 * function or policy, and every table closed. Read from the generated files, not the planner.
 */

const CLAUDE_CODE = findToolProfile('claude-code')!;
const TARGETS: ContractTarget[] = ['supabase', 'typescript', 'laravel'];
const file = (files: { path: string; content: string }[], end: string) =>
  files.find((f) => f.path.endsWith(end))?.content;
/** Functions a pack may define with no operation: helpers and the rules' own triggers. */
const HELPERS = /^(has_role|set_updated_at|goship_immutable_[a-z_]+)$/;

for (const s of [workflow, grove])
  describe(`C3-D2 ${s.name}-typed exposes nothing while every operation is held`, () => {
    for (const target of TARGETS)
      it(`${target}: no operation, route, function or policy; every table closed`, () => {
        const c = compileSample(typedSample(s), target);
        expect(contractBlocked(c)).toEqual([]);
        const ops = c.operations.map((o) => o.id);
        expect(new Set(operationBlocks(c).map((f) => f.subject))).toEqual(new Set(ops));
        const pack = packOf(c, backendContent, CLAUDE_CODE);
        expect(pack.phases.length).toBeGreaterThan(0);
        const files = pack.files;
        const api = JSON.parse(file(files, 'docs/openapi.json')!) as { paths: object };
        expect(Object.keys(api.paths)).toEqual([]);
        if (target !== 'supabase') {
          const runtime = file(files, 'contract.json')!;
          expect((JSON.parse(runtime) as { operations: unknown[] }).operations).toEqual([]);
          const held = JSON.parse(file(files, 'goship/held-routes.json')!) as { id: string }[];
          expect(held.map((h) => h.id).sort()).toEqual([...ops].sort());
        }
        if (target === 'laravel')
          expect(file(files, 'routes/api.php')!).not.toMatch(/\[OperationController::class/);
        const sql = files
          .filter((f) => /migrations\/(sql\/)?[^/]+\.sql$/.test(f.path))
          .map((f) => f.content)
          .join('\n');
        expect(sql).not.toBe('');
        const policies = [...sql.matchAll(/create policy "(\w+)" on public\.("?)(\w+)\2/g)];
        const fns = [...sql.matchAll(/create or replace function public\."?(\w+)"?\(/g)];
        for (const f of fns) expect(f[1]).toMatch(HELPERS);
        const grants = sql.match(/^\s*grant [^;]+;/gm) ?? [];
        if (target !== 'supabase') {
          // Server stacks: only the server reaches the database; no role is granted anything.
          expect(policies).toEqual([]);
          expect(grants).toEqual([]);
          return;
        }
        // Supabase: every table has row-level security, and no policy opens one (deny-all).
        const tables = [...sql.matchAll(/create table if not exists public\.("?)(\w+)\1/g)].map(
          (m) => m[2],
        );
        expect(tables.length).toBeGreaterThan(0);
        for (const t of tables)
          expect(sql).toMatch(
            new RegExp(`alter table public\\."?${t}"? enable row level security`),
          );
        expect(policies.map((m) => m[3])).toEqual(['user_roles']);
        for (const g of grants)
          expect(g).toMatch(
            /^\s*grant (select on public\.|usage on schema public|execute on function public\.has_role)/,
          );
      });
  });

describe('C3-D2 compatibility (v1–v4, stored revisions)', () => {
  const stored = compileSample(typedSample(workflow));

  it('a stored v4 revision reads back unchanged and validation never rewrites it', () => {
    const copy = structuredClone(stored);
    expect(readContractContent(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    validateContract({ ...stored, validation: [] }, stored, [stored]);
    expect(stored).toEqual(copy);
  });

  it('a stored v3 row (no typed drafts) keeps its stored findings and stays blocked on re-validation', () => {
    const blocked = compileSample(workflow);
    const v3 = {
      ...blocked,
      version: 3,
      invariants: blocked.invariants.map(
        ({ kind: _k, spec: _s, typing: _t, drafted: _d, critical: _c, ...v }) => v,
      ),
    } as unknown as BackendContractContent;
    const read = readContractContent(v3);
    expect(contractBlocked(read).map((f) => f.subject)).toEqual(
      contractBlocked(blocked).map((f) => f.subject),
    );
    expect(contractBlocked(validateContract({ ...read, validation: [] })).length).toBeGreaterThan(
      0,
    );
  });
});
