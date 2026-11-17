/** Naming rules shared by every backend artifact: tables snake_case plural, code camelCase. */

const words = (s: string) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());

export const snake = (s: string) => words(s).join('_') || 'item';

export const camel = (s: string) =>
  words(s)
    .map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join('') || 'item';

/** English plural for table names (`category` → `categories`, `box` → `boxes`). */
export function plural(w: string): string {
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/.test(w)) return `${w}es`;
  return `${w}s`;
}

/** `Order Item` → `order_items`. */
export function tableName(entity: string): string {
  const parts = snake(entity).split('_');
  parts[parts.length - 1] = plural(parts[parts.length - 1]!);
  return parts.join('_');
}

/** Case- and space-insensitive key, for matching names the AI wrote to names in the contract. */
export const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Finds a name in a list, tolerating case, spaces and a trailing plural `s`. */
export function findName(names: string[], wanted: string): string | undefined {
  const k = nameKey(wanted);
  return (
    names.find((n) => nameKey(n) === k) ??
    names.find((n) => nameKey(n) === k.replace(/e?s$/, '') || `${nameKey(n)}s` === k)
  );
}

/** Splits an AI comma list (`Booking, Room`) into trimmed items. */
export const list = (s: string) =>
  s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter((x) => x && !/^(none|n\/a|-)$/i.test(x));
