import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import fixture from '../__fixtures__/v1/toollib-contract.json';
import { laravelRuleFiles } from './laravel/rule-files';
import { ruleFiles } from './typescript/files';
import { runtimeContract } from './typescript/runtime-contract';
import { requiredLines } from './update-todo';

const c = fixture as unknown as BackendContractContent;
const ts = ruleFiles(c);
const php = laravelRuleFiles(c);
const file = (files: { path: string; content: string }[], end: string) =>
  files.find((f) => f.path.endsWith(end))?.content ?? '';

describe('an update with no input (V1 C5)', () => {
  it('gets a rule file that sets the values it changes', () => {
    expect(file(ts, 'mark-notification-read.ts')).toContain('set values.read (read)');
    expect(file(php, 'MarkNotificationReadRule.php')).toContain('set values.read (read)');
  });
});

describe('rule completion safety (V1 C5)', () => {
  const op = runtimeContract(c).operations.find((o) => o.requires?.length)!;

  it('every required rule has its stated line', () => {
    for (const o of runtimeContract(c).operations)
      expect(requiredLines(o)).toHaveLength(o.requires?.length ?? 0);
  });

  it('a rule file records the required rules it implements', () => {
    const line = requiredLines(op)[0]!;
    expect(ts.map((f) => f.content).join('\n')).toContain(JSON.stringify(line).slice(1, -1));
    expect(php.map((f) => f.content).join('\n')).toContain('public const COVERS = [');
  });

  it('a done file that misses a new or changed required rule is pending again', () => {
    const index = file(ts, 'rules/index.ts');
    expect(index).toContain('!m.done || required(k).some((r) => !(m.covers ?? []).includes(r))');
  });
});
