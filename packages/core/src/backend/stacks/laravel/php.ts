/** A PHP single-quoted string literal. */
export const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** One line of text (for PHP comments). */
export const line = (s: string) => s.replace(/\s+/g, ' ').trim();

/** `bookVisit` → `BookVisit`. */
export const studly = (id: string) => id.replace(/^./, (ch) => ch.toUpperCase());
