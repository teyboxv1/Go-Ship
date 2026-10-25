/** Filler words AIs add around a role name ("Customer journey", "the admins' flow"). */
const FILLER = /\b(the|a|an|journey|journeys|flow|flows|user|users|role|path)\b/g;

/** Comparable form of a role or screen name: lowercase, no filler, no punctuation, singular. */
export function roleKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(FILLER, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w))
    .join(' ');
}

/** True when two names mean the same role, e.g. "Customer" ≈ "Customers" ≈ "Customer journey". */
export function sameRole(a: string, b: string): boolean {
  const x = roleKey(a);
  const y = roleKey(b);
  if (!x || !y) return a.trim().toLowerCase() === b.trim().toLowerCase();
  return x === y;
}

/** The canonical name from `names` that `name` refers to, or the name itself when none matches. */
export function canonicalName(name: string, names: string[]): string {
  return names.find((n) => sameRole(n, name)) ?? name.trim();
}
