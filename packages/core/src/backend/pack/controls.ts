import type { BackendContent, BackendContractContent, BackendControl } from '@go-ship/schemas';

const RANK = { none: 0, low: 1, high: 2 } as const;

/**
 * Controls that apply to this app's threat model (Phase 2, §7): a control enters when any of its
 * `when` conditions holds, so a static catalog never gets payment or tenant rules it cannot use.
 */
export function selectControls(
  c: Pick<BackendContractContent, 'capabilities' | 'target'>,
  content: BackendContent,
): BackendControl[] {
  if (c.target === 'none') return [];
  return content.controls.filter(
    (ctl) =>
      (!ctl.stacks || ctl.stacks.includes(c.target)) &&
      ctl.when.some(
        (w) => w === 'always' || RANK[c.capabilities[w.capability].level] >= RANK[w.min],
      ),
  );
}

/** `- **Deny by default** (ASVS V8 · API1, API5): rule — Check: …` */
export function controlLine(ctl: BackendControl): string {
  const refs = [
    ctl.asvs.length ? `ASVS ${ctl.asvs.join(', ')}` : '',
    ctl.apiTop10.length ? ctl.apiTop10.join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `- **${ctl.title}**${refs ? ` (${refs})` : ''}: ${ctl.rule} — Check: ${ctl.check}`;
}
