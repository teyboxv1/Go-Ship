import { describe, expect, it } from 'vitest';
import { sampleIdeas } from '../../../tests/fixtures/load';
import { connectTestClient } from './client';

const tricky = [
  'Line one\n\n  indented line\twith tab\n- bullet ✅\n- another 🚀',
  'منصة عربية لحجز المواعيد مع الأطباء، تدعم الكتابة من اليمين إلى اليسار. يمكن للمريض اختيار الطبيب.',
  'Mixed 中文 / English / العربية text with "quotes", <tags>, & ampersands and emoji 👩‍💻.',
  'x'.repeat(9_990) + ' end.',
];

describe('Stage 1 input integrity (round-trip through MCP)', () => {
  it.each(tricky.map((t, i) => [i, t]))(
    'case %i: get_raw_input is byte-identical',
    async (_, ideaText) => {
      const { call } = await connectTestClient();
      const created = await call('create_project', {
        name: 'Integrity',
        ideaText,
        projectType: 'web-app',
        expertise: 'vibe-coder',
      });
      expect(created.isError, created.text).toBe(false);
      const raw = await call('get_raw_input', { projectId: created.data.project.id });
      expect(raw.data.ideaText).toBe(ideaText);
      expect(Buffer.from(raw.data.ideaText).equals(Buffer.from(ideaText))).toBe(true);
    },
  );

  it('rejects input over the max length instead of truncating', async () => {
    const { call } = await connectTestClient();
    const r = await call('create_project', {
      name: 'Too long',
      ideaText: 'y'.repeat(10_001),
      projectType: 'web-app',
      expertise: 'vibe-coder',
    });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/longer than 10000/);
  });

  it.each(sampleIdeas.map((s) => [s.slug, s.input]))(
    '%s: every input sentence appears in the Blueprint; nothing inferred is shown as user-stated',
    async (_, input) => {
      const { call } = await connectTestClient();
      const { project } = (await call('create_project', input)).data;
      const { blueprint } = (await call('extract_blueprint', { projectId: project.id })).data;
      const items = [
        'goals',
        'targetUsers',
        'coreFeatures',
        'pages',
        'userFlows',
        'constraints',
      ].flatMap((s) => blueprint[s]);
      const userTexts = items
        .filter((i: any) => i.source === 'user')
        .map((i: any) => i.text)
        .join('\n');
      const sentences = input.ideaText
        .split(/(?<=[.!?؟])\s+|\n+/u)
        .map((s: string) => s.trim())
        .filter(Boolean);
      for (const s of sentences) expect(userTexts).toContain(s);
      for (const i of items) if (i.source === 'inferred') expect(i.status).toBe('unconfirmed');
    },
  );
});
