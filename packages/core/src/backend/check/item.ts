import type { BackendCheckItem, ProjectSnapshot } from '@go-ship/schemas';

type Item = Omit<BackendCheckItem, 'paths' | 'fix'> & { paths?: string[]; fix?: string };

/** A check item with empty paths and fix by default. */
export const item = (x: Item): BackendCheckItem => ({ paths: [], fix: '', ...x });

/** Snapshot files whose path matches. */
export const files = (s: ProjectSnapshot, re: RegExp) => s.files.filter((f) => re.test(f.path));
