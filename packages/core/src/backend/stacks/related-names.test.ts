import { describe, expect, it } from 'vitest';
import { compileOpenApi } from '../api/openapi';
import { adapterMap } from '../api/adapter-map';
import { toolLibrary } from '../test-fixtures-toollib';
import { relatedNames } from './related-names';

const c = toolLibrary();
const names = (id: string, x = c) =>
  relatedNames(
    x,
    x.operations.find((o) => o.id === id)!,
  ).map((r) => r.key);

describe('names of linked rows', () => {
  it('come from the tables the operation lists, one name per link', () => {
    expect(names('browseTools')).toEqual(['owner_name']);
    expect(names('getTool')).toEqual(['owner_name']);
    expect(names('listMyBookings')).toEqual(['tool_name', 'owner_name', 'borrower_name']);
    expect(names('listMyTools')).toEqual([]);
    expect(names('createTool')).toEqual([]);
    // The calendar lists the tool only: never a person.
    expect(names('getToolAvailability')).toEqual(['tool_name']);
  });

  it('never a private column, unless a read rule lists it', () => {
    const x = structuredClone(c);
    const member = x.entities.find((e) => e.name === 'Member')!;
    member.fields.find((f) => f.column === 'name')!.pii = true;
    expect(names('getTool', x)).toEqual(['owner_name']);
    for (const p of x.policies)
      if (p.entity === 'Member') p.fields = p.fields?.filter((f) => f !== 'name');
    expect(names('getTool', x)).toEqual([]);
  });

  it('are in the API document and the frontend instructions', () => {
    const doc = JSON.stringify(
      (compileOpenApi(c, 'T').paths as Record<string, unknown>)['/api/tools/browse-tools'] ??
        compileOpenApi(c, 'T').paths,
    );
    expect(doc).toContain('owner_name');
    const note = (id: string) => adapterMap(c).find((a) => a.operation === id)!.note;
    expect(note('browseTools')).toContain('rows also carry owner_name');
    expect(note('listMyTools')).not.toContain('rows also carry');
    const supabase = adapterMap(toolLibrary('supabase'));
    expect(supabase.some((a) => a.note.includes('rows also carry'))).toBe(false);
  });
});
