import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanProject } from './scan-project';

const tree = (files: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), 'gs-scan-'));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), c);
  }
  return root;
};

describe('scanProject', () => {
  it('reads source files and package.json deps; skips deps, builds, secrets and lockfiles', async () => {
    const root = tree({
      'package.json': JSON.stringify({
        dependencies: { next: '15' },
        devDependencies: { tailwindcss: '4' },
      }),
      'src/app/page.tsx': 'export default function Home() {}',
      'node_modules/x/index.js': 'nope',
      '.next/server.js': 'nope',
      '.env.local': 'SECRET=1',
      'pnpm-lock.yaml': 'lock',
      'public/logo.png': 'binary',
    });
    const s = await scanProject(root);
    expect(s.files.map((f) => f.path).sort()).toEqual(['package.json', 'src/app/page.tsx']);
    expect(s.dependencies).toEqual({ tailwindcss: '4', next: '15' });
  });

  it('never follows symlinks out of the folder', async () => {
    const outside = tree({ 'secret.ts': 'TOP SECRET' });
    const root = tree({ 'src/a.ts': 'a' });
    symlinkSync(outside, join(root, 'src/link'));
    symlinkSync(join(outside, 'secret.ts'), join(root, 'src/b.ts'));
    const s = await scanProject(root);
    expect(s.files.map((f) => f.path)).toEqual(['src/a.ts']);
  });

  it('rejects relative or missing paths and respects limits', async () => {
    await expect(scanProject('relative/path')).rejects.toThrow(/absolute/);
    await expect(scanProject('/definitely/not/here')).rejects.toThrow(/No project folder/);
    const root = tree({
      'a-big.ts': 'z'.repeat(100),
      'b.ts': 'x'.repeat(10),
      'c.ts': 'y'.repeat(10),
    });
    const s = await scanProject(root, {
      maxFiles: 1,
      maxFileBytes: 50,
      maxTotalBytes: 1000,
      maxDepth: 5,
    });
    expect(s.files).toHaveLength(1);
    expect(s.truncated).toBe(true);
    expect(s.skipped).toBe(1);
  });
});
