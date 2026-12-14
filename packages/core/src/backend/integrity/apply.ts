import type { BuildSpecContent, ColumnCheck, ContractEntity } from '@go-ship/schemas';
import type { Overlap } from '../draft-parse';
import { isMiss, resolveColumn, resolveEntity, unresolvedIssue } from '../resolve';
import { inclusiveRange } from '../compile/range';
import { parseCheck, parseDerived } from './parse';

const addCheck = (e: ContractEntity, c: ColumnCheck) => {
  const same = (x: ColumnCheck) =>
    x.column === c.column && x.kind === c.kind && x.other === c.other;
  // A rule from the AI or the notes replaces Go Ship's default limit for that column.
  e.checks = [
    ...e.checks.filter((x) => !(same(x) && x.source === 'default')),
    ...(e.checks.some((x) => same(x) && x.source !== 'default') ? [] : [c]),
  ];
};

const INACTIVE = /cancel|reject|declin|refund|expire|no_?show|void|fail/i;

/**
 * No double booking for overlapping times (not just identical start times): an exclusion on the
 * resource + time range. A table without an end column gets one, and `start < end` is checked.
 * Cancelled-like statuses do not block the slot.
 */
export function addExclusion(entities: ContractEntity[], o: Overlap, source: string) {
  // `o` comes from parseConcurrency, whose names went through the resolver already.
  const e = entities.find((x) => x.name === o.entity)!;
  let end = o.end;
  if (!end) {
    end = 'ends_at';
    if (!e.fields.some((f) => f.column === end))
      e.fields.push({
        name: 'endsAt',
        column: end,
        type: 'timestamptz',
        nullable: false,
        unique: false,
        pii: false,
        serverOnly: false,
        staffOnly: false,
        caseInsensitive: false,
        notes: 'End of the booked time',
      });
  }
  if (e.exclusions.some((x) => x.resource === o.resource && x.start === o.start)) return;
  const status = e.fields.find((f) => f.type === 'enum' && /status|state/i.test(f.name));
  e.exclusions.push({
    resource: o.resource,
    start: o.start,
    end,
    statusColumn: status?.column,
    ignoreStatuses: (status?.enumValues ?? []).filter((v) => INACTIVE.test(v)),
    source,
  });
  // V1 (C5): inclusive dates may start and end on the same day.
  const op = inclusiveRange(e, o.start, end) ? '<=' : '<';
  addCheck(e, { kind: 'compare', column: o.start, op, other: end, source });
}

/** The AI's `checks` and `derived` lines → CHECK constraints and calculated columns. */
export function applyDraftRules(
  entities: ContractEntity[],
  checks: string[],
  derived: string[],
): string[] {
  const issues: string[] = [];
  for (const line of checks) {
    const r = parseCheck(line, entities, 'draft');
    if ('issue' in r) issues.push(r.issue!);
    else
      addCheck(
        entities.find((e) => e.name === r.entity)!,
        r.check,
      );
  }
  for (const line of derived) {
    const r = parseDerived(line, entities);
    if ('issue' in r) {
      issues.push(r.issue!);
      continue;
    }
    const f = entities.find((e) => e.name === r.entity)!.fields.find((x) => x.column === r.field)!;
    f.derived = r.derived;
    f.serverOnly = true;
  }
  return issues;
}

const RANGE_NOTE = /(-?\d+(?:\.\d+)?)\s*(?:–|-|to|\.\.)\s*(-?\d+(?:\.\d+)?)/i;
const LENGTH_NOTE = /max(?:imum)?\s*(\d+)\s*(?:chars?|characters)/i;

/** Limits the spec already states in field notes ("1–10", "max 280 chars") become checks too. */
export function checksFromNotes(entities: ContractEntity[], spec: BuildSpecContent): string[] {
  const issues: string[] = [];
  for (const se of spec.entities) {
    const e = resolveEntity(entities, se.name);
    if (!e) continue;
    for (const sf of se.fields) {
      if (!sf.notes || !(LENGTH_NOTE.test(sf.notes) || RANGE_NOTE.test(sf.notes))) continue;
      const r = resolveColumn(e, sf.name);
      if (isMiss(r) || !r.field) {
        issues.push(
          unresolvedIssue(
            `limit in the notes of ${se.name}.${sf.name}`,
            isMiss(r) ? r : null,
            e.name,
          ),
        );
        continue;
      }
      const f = r.field;
      const len = LENGTH_NOTE.exec(sf.notes);
      const range = RANGE_NOTE.exec(sf.notes);
      if (len && f.type === 'text')
        addCheck(e, { kind: 'length', column: f.column, max: Number(len[1]), source: 'notes' });
      else if (range && ['int', 'numeric', 'money'].includes(f.type)) {
        const k = f.type === 'money' ? 100 : 1;
        addCheck(e, {
          kind: 'range',
          column: f.column,
          min: Math.round(Number(range[1]) * k),
          max: Math.round(Number(range[2]) * k),
          source: 'notes',
        });
      }
    }
  }
  return issues;
}

const TEXT_LIMIT: [RegExp, number][] = [
  [/email/i, 320],
  [/phone|mobile/i, 32],
  [/(^|_)(name|title|slug|code|city|country)$/i, 200],
  [/description|notes?|bio|body|content|message|comment|text/i, 5000],
];

/** Safe default text limits (so a 10 MB "name" cannot be stored); emails unique ignoring case. */
export function defaultTextLimits(entities: ContractEntity[]) {
  for (const e of entities)
    for (const f of e.fields.filter((x) => x.type === 'text' && !x.derived)) {
      const max = TEXT_LIMIT.find(([re]) => re.test(f.column))?.[1] ?? 1000;
      addCheck(e, { kind: 'length', column: f.column, max, source: 'default' });
      if (/email/i.test(f.column) && f.unique) {
        f.caseInsensitive = true;
        f.unique = false;
      }
    }
}

const CURRENCIES: [RegExp, string][] = [
  [/\b(SAR|SR)\b|ريال|halala/i, 'SAR'],
  [/\bAED\b|dirham/i, 'AED'],
  [/\bKWD\b/i, 'KWD'],
  [/\bQAR\b/i, 'QAR'],
  [/\bEGP\b/i, 'EGP'],
  [/\bEUR\b|€/i, 'EUR'],
  [/\bGBP\b|£/i, 'GBP'],
  [/\bUSD\b|\$|dollars?\b|cents?\b/i, 'USD'],
];

/** The app's currency, from the spec's own words; null when nothing says it (asked as a decision). */
export function detectCurrency(spec: BuildSpecContent): string | null {
  const text = [
    ...spec.entities.flatMap((e) => [...e.fields.map((f) => f.notes), ...e.sampleExamples]),
    ...spec.rules.flatMap((r) => [r.given, r.when, r.then]),
  ].join(' ');
  return CURRENCIES.find(([re]) => re.test(text))?.[1] ?? null;
}
