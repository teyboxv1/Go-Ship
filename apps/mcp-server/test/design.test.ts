import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

const IDEA =
  'An app for my coffee shop in Arabic and English: customers browse the menu and order for pickup. Warm coffee colors.';

describe('Design Direction', () => {
  it('design_options returns three contrast-checked options and a recommended default', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, IDEA);
    await grillUntil(call, id);
    const out = (await call('design_options', { projectId: id })).data;
    expect(out.options.map((o: any) => o.id)).toEqual(['recommended', 'alternative', 'your-words']);
    for (const o of out.options) expect(o.contrast.every((c: any) => c.passes)).toBe(true);
    expect(out.current.confirmed).toBe(false);
    expect(out.current.palette.primary).toBe(out.options[0].palette.primary);
  });

  it('choose_design saves the pick with tweaks; unknown options are rejected', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, IDEA);
    await grillUntil(call, id);
    const { design } = (
      await call('choose_design', {
        projectId: id,
        optionId: 'alternative',
        overrides: { primary: '#6F4E37', mode: 'dark' },
      })
    ).data;
    expect(design).toMatchObject({ id: 'alternative', confirmed: true, mode: 'dark' });
    expect(design.palette.primary).toBe('#6F4E37');
    const again = (await call('design_options', { projectId: id })).data;
    expect(again.current.palette.primary).toBe('#6F4E37');

    const bad = await call('choose_design', { projectId: id, optionId: 'nope' });
    expect(bad.isError).toBe(true);
    const badColor = await call('choose_design', {
      projectId: id,
      optionId: 'recommended',
      overrides: { primary: 'brown' },
    });
    expect(badColor.isError).toBe(true);
  });
});
