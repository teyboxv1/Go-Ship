import { backendContent, findToolProfile } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { buildBackendPack } from '../pack';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import { toolLibrary } from '../test-fixtures-toollib';
import { adapterMap } from './adapter-map';
import { compileOpenApi } from './openapi';
import { checkOpenApi } from './openapi-check';

/*
 * Output quality F-18 and F-23: the API document, the frontend instructions and the phases say what
 * the generated server really does (sign-in, inputs, money, status codes, names and file paths).
 */

interface Op {
  operationId: string;
  responses: Record<string, unknown>;
  security: Record<string, unknown>[];
  parameters?: { name: string; required?: boolean }[];
}
interface Doc {
  paths: Record<string, Record<string, Op>>;
  components: {
    schemas: Record<string, { properties: Record<string, Record<string, unknown>> }>;
    securitySchemes: Record<string, { in?: string; name?: string }>;
  };
}
const STACKS = ['typescript', 'laravel'] as const;
const docOf = (stack: (typeof STACKS)[number]) =>
  compileOpenApi(toolLibrary(stack), 'Tool Library') as unknown as Doc;
const opsOf = (d: Doc) =>
  new Map(Object.values(d.paths).flatMap((p) => Object.values(p).map((o) => [o.operationId, o])));

describe.each(STACKS)('OpenAPI of the %s server', (stack) => {
  const c = toolLibrary(stack);
  const doc = docOf(stack);
  const ops = opsOf(doc);

  it('is valid and signs in with the session cookie only', () => {
    expect(checkOpenApi(doc as unknown as Record<string, unknown>, c)).toEqual([]);
    expect(Object.keys(doc.components.securitySchemes)).toEqual(['session']);
    expect(doc.components.securitySchemes.session!.in).toBe('cookie');
    expect(ops.get('listMyTools')!.security).toEqual([{ session: [] }]);
  });

  it('gives each action the status codes the runtime answers', () => {
    for (const rc of runtimeContract(c).operations.filter((o) => o.exposure !== 'internal')) {
      const codes = Object.keys(ops.get(rc.id)!.responses);
      expect(codes, rc.id).toContain(rc.kind === 'create' ? '201' : '200');
      expect(codes, rc.id).toEqual(expect.arrayContaining(['401', '403', '429', '500', '503']));
      expect(codes.includes('422'), rc.id).toBe(rc.kind !== 'list');
      expect(codes.includes('501'), rc.id).toBe('requires' in rc && !!rc.requires);
    }
  });

  it('says money is in minor units, with the limits the server checks', () => {
    const deposit = doc.components.schemas.CreateToolInput!.properties.depositAmount!;
    expect(deposit).toMatchObject({ type: 'integer', minimum: 0, maximum: 100000 });
    expect(deposit.description).toContain('40.00 is 4000');
    const tool = c.entities.find((e) => e.name === 'Tool')!;
    const kept = tool.checks.find((x) => x.column === 'name' && x.kind === 'length');
    expect(doc.components.schemas.CreateToolInput!.properties.name!.maxLength).toBe(
      kept && 'max' in kept ? kept.max : undefined,
    );
  });

  it('asks for an Idempotency-Key only where the server replays it, and lists the sign-in routes', () => {
    const key = (id: string) => ops.get(id)!.parameters?.some((p) => p.name === 'Idempotency-Key');
    expect(key('createBookingRequest')).toBe(true);
    expect(key('approveBooking')).toBe(false);
    expect([...ops.keys()]).toEqual(expect.arrayContaining(['authSignUp', 'authSignIn']));
  });
});

describe('what the frontend is told', () => {
  const note = (id: string, stack: 'typescript' | 'supabase' = 'typescript') =>
    adapterMap(toolLibrary(stack)).find((a) => a.fn === id)!.note;

  it('whose rows come back, what the input holds and what is not available yet', () => {
    expect(note('listMyTools')).toMatch(/only the signed-in person's own rows/);
    expect(note('getToolAvailability')).toMatch(/start_date, end_date only/);
    expect(note('createTool')).toMatch(/depositAmount in minor units of USD/);
    expect(note('createBookingRequest')).toMatch(/501 until its rules are built \(R3, R4\)/);
    // Everyone's tools, so nothing about whose rows: only the names they carry.
    expect(note('browseTools')).toMatch(/^rows also carry owner_name \(/);
  });

  it('on Supabase the call filters by the person itself (row rules cannot know which list asked)', () => {
    expect(note('listMyTools', 'supabase')).toContain(".eq('owner_id', user.id)");
    expect(note('listMyBookings', 'supabase')).toContain(
      ".or('borrower_id.eq.' + user.id + ',owner_id.eq.' + user.id)",
    );
  });
});

describe.each(STACKS)('the %s pack', (stack) => {
  const pack = buildBackendPack({
    contract: toolLibrary(stack),
    content: backendContent,
    tool: findToolProfile('claude-code')!,
    projectName: 'Tool Library',
    revision: 1,
  });
  const text = pack.phases.map((p) => p.markdown).join('\n');

  it('names only files it ships', () => {
    const shipped = new Set(pack.files.map((f) => f.path));
    const named = [...text.matchAll(/`((?:goship|docs|server)\/[\w./-]+\.(?:md|sql|json|ts))`/g)];
    expect(named.length).toBeGreaterThan(3);
    for (const [, path] of named) expect(shipped.has(path!), path).toBe(true);
  });

  it('asks for no payment work in an app without payments', () => {
    expect(text).not.toMatch(/webhook|test payment|provider's test mode/i);
  });

  it('names the variables the server reads', () => {
    expect(text).toContain(stack === 'typescript' ? '`BETTER_AUTH_SECRET`' : '`APP_KEY`');
    expect(text).not.toMatch(/`AUTH_SECRET`/);
    expect(text).toContain('goship/database/app-user.sql');
  });
});
