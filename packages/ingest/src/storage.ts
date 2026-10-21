import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** Local file storage for the prototype (one folder per owner). */
export function createFileStorage(rootDir: string) {
  const root = resolve(rootDir);
  const safe = (p: string) => {
    const full = resolve(root, p);
    if (!full.startsWith(root)) throw new Error('Invalid storage path');
    return full;
  };
  return {
    async save(relPath: string, bytes: Uint8Array): Promise<string> {
      const full = safe(relPath);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, bytes);
      return relPath;
    },
    read: (relPath: string) => readFile(safe(relPath)),
    pathFor: (ownerId: string, id: string, ext: string) =>
      join(ownerId.replace(/[^\w-]/g, ''), `${id}.${ext.replace(/\W/g, '')}`),
  };
}
export type FileStorage = ReturnType<typeof createFileStorage>;
