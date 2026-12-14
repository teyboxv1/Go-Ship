import type { ProofCopy } from '../types';

/*
 * Technical proof: short excerpts from this repository, each with the file it comes from and the
 * test or script that checks the behaviour. proof.test.ts fails if an excerpt line no longer
 * occurs verbatim in its source, or if a path disappears, so a claim cannot silently go stale.
 */
export const proofCopy = (brand: string): ProofCopy => ({
  kicker: 'Technical proof',
  title: 'What it generates, and how that is checked.',
  lead: `Short excerpts from the ${brand} repository. Each one names the file it comes from and the test that checks it.`,
  sourceLabel: 'Source',
  checkedByLabel: 'Checked by',
  items: [
    {
      label: 'Backend contract',
      title: 'Every rule gets an enforcement and a test',
      body: 'The plan for a sample barber-booking project turns “one booking per slot” into a database constraint with a named test.',
      excerpt: [
        '"id":"INV-1","source":"R1","statement":"One booking per slot"',
        '"enforcement":"constraint","location":"Appointment(barber,startsAt)"',
        '"verification":"pgtap","testId":"T-INV-1"',
      ],
      source: 'packages/core/src/backend/__fixtures__/b5.5/barber.typescript.contract.json',
      checkedBy: 'packages/core/src/backend/decisions/recompile.test.ts',
    },
    {
      label: 'Held operations',
      title: 'Unclear permissions are held, not guessed',
      body: 'When it cannot tell who may run an action, the action is not generated, and the generated tests prove no route serves it.',
      excerpt: [
        'for (const h of held)',
        "it(h.id + ' is held: no route serves it (404)', async () => {",
        'cookie: staff.cookie,',
        'expect(r.status).toBe(404);',
      ],
      source: 'packages/content/src/backend/runtime/typescript/tests/backend.test.ts',
      checkedBy: 'packages/core/src/backend/stacks/held-routes.test.ts',
    },
    {
      label: 'Tenant isolation',
      title: 'One shop never sees another shop’s rows',
      body: 'For multi-shop apps the generated suite signs in as a user of another shop and checks they can neither list nor change the row.',
      excerpt: [
        'it("another shop\'s user never sees or changes its rows", async () => {',
        'expect((asOther.body?.items ?? []).map((x) => x.id)).not.toContain(row.id);',
        'expect([403, 404]).toContain(r.status);',
      ],
      source: 'packages/content/src/backend/runtime/typescript/tests/backend.test.ts',
      checkedBy: '.github/workflows/ci.yml',
    },
    {
      label: 'Database security',
      title: 'Row-level security, and roles set only by the server',
      body: 'Generated Supabase migrations turn on row-level security. Users can read only their own role, and roles are granted on the server, never by the user.',
      excerpt: [
        'alter table public.user_roles enable row level security;',
        'create policy "user_roles_read_own" on public.user_roles',
        'for select to authenticated using (user_id = auth.uid());',
        '-- Roles are granted with the service role (server side), never by the user themselves.',
      ],
      source: 'packages/core/src/backend/compile/helpers-sql.ts',
      checkedBy: 'packages/core/src/backend/compile/pgtap-grants.db.test.ts',
    },
    {
      label: 'Mutation testing',
      title: 'The tests are broken on purpose',
      body: 'The full verification run removes the shop filter on purpose. If the isolation test still passes, the run fails.',
      excerpt: [
        '- name: Mutation check (marketplace-sellers, tenant scope leaking)',
        "c.entities.Listing.tenantSql+=' or true'",
        'echo "The suite passed with a leaking tenant scope: the tests do not protect it." >&2',
      ],
      source: '.github/workflows/ci.yml',
      checkedBy: 'scripts/ci-local/workflow.ts',
    },
    {
      label: 'Verification evidence',
      title: 'Each security case is recorded',
      body: 'Every generated security case is recorded as passed, failed or not run, and a run fails if any case failed or did not run.',
      excerpt: [
        'export const EvidenceStatusSchema = z.enum([',
        "'executed-passed',",
        "'executed-failed',",
        "'not-executed',",
      ],
      source: 'packages/schemas/src/backend-security.schema.ts',
      checkedBy: 'scripts/security-evidence.ts',
    },
  ],
  note: 'Excerpts are shortened. An automated test checks that each one still matches its source file.',
});
