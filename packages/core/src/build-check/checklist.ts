import type { ChecklistResult } from '@go-ship/schemas';
import type { Requirement } from './check-features';
import type { CheckContext } from './context';
import { coverageOf } from './text';

export interface StaticFacts {
  missingPages: string[];
  unlinked: string[];
  rtlOk: boolean | null;
  designOk: boolean;
  states: { viewsChecked: number; viewsMissing: number };
  /** Responsive styles found / a phone blocker (fixed widths, no viewport, no breakpoints). */
  responsive: { found: boolean; blocked: boolean };
  /** Structure folders not found (null = no structure was asked for). */
  missingFolders: string[] | null;
  requirements: Requirement[];
}

/** "Done when" items of a phase prompt. */
export const doneWhen = (markdown: string) =>
  (markdown.split('## Done when')[1] ?? '')
    .split('\n')
    .map((l) => l.match(/^- \[[ x]\] (.+)$/)?.[1]?.trim())
    .filter((x): x is string => !!x);

const r = (item: string, status: ChecklistResult['status'], evidence: string): ChecklistResult => ({
  item,
  status,
  evidence,
  source: 'static',
});

/** Maps each check to evidence from the static scan; what code alone cannot prove stays "unclear". */
export function evaluateChecklist(ctx: CheckContext, f: StaticFacts): ChecklistResult[] {
  return doneWhen(ctx.phase.markdown).map((item) => {
    if (/reachable from the navigation/i.test(item)) {
      const bad = [
        ...f.missingPages.map((p) => `missing ${p}`),
        ...f.unlinked.map((u) => `${u} not linked`),
      ];
      return bad.length
        ? r(item, 'fail', bad.join('; '))
        : r(item, 'pass', `${ctx.routes.length} routes found and linked`);
    }
    if (/folders match the structure/i.test(item)) {
      if (!f.missingFolders) return r(item, 'unclear', '');
      return f.missingFolders.length
        ? r(item, 'fail', `missing ${f.missingFolders.join(', ')}`)
        : r(item, 'pass', 'All structure folders found');
    }
    if (/navigation works on a phone|360px|phone, tablet|responsive/i.test(item)) {
      if (f.responsive.blocked) return r(item, 'fail', 'See the responsive findings');
      return f.responsive.found
        ? r(item, 'pass', 'Breakpoints found and nothing fixed wider than a phone')
        : r(item, 'unclear', 'No responsive classes or media queries found — check on a phone');
    }
    if (/rtl|arabic/i.test(item))
      return f.rtlOk === false
        ? r(item, 'fail', 'No RTL direction or logical spacing')
        : r(item, f.rtlOk ? 'pass' : 'unclear', f.rtlOk ? 'dir/logical spacing found' : '');
    if (/loading, empty and error/i.test(item)) {
      return f.states.viewsMissing
        ? r(
            item,
            'fail',
            `${f.states.viewsMissing} of ${f.states.viewsChecked} data screens miss a state`,
          )
        : r(
            item,
            f.states.viewsChecked ? 'pass' : 'unclear',
            `${f.states.viewsChecked} data screens checked`,
          );
    }
    if (/design tokens|fonts from phase 1/i.test(item))
      return r(
        item,
        f.designOk ? 'pass' : 'fail',
        f.designOk ? 'Tokens and fonts in use' : 'See design findings',
      );
    if (
      /console errors|without errors|looks consistent|contrast|focus|touch|hover|motion|tap target/i.test(
        item,
      )
    ) {
      return r(item, 'unclear', 'Needs a look at the running app');
    }
    const req = f.requirements.find(
      (q) =>
        item.toLowerCase().includes(q.text.toLowerCase()) ||
        q.text.toLowerCase().includes(item.replace(/ works$/i, '').toLowerCase()),
    );
    if (req)
      return r(
        item,
        req.status === 'found' ? 'pass' : req.status === 'missing' ? 'fail' : 'unclear',
        req.status === 'found'
          ? 'Code found'
          : req.status === 'missing'
            ? 'No code found'
            : 'Partly found',
      );
    const { score } = coverageOf(item, new Set(ctx.vocab));
    return r(item, score >= 0.6 ? 'pass' : 'unclear', score >= 0.6 ? 'Code found' : '');
  });
}
