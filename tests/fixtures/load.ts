import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('./sample-ideas/', import.meta.url);

export const sampleIdeas = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({
    slug: f.replace('.json', ''),
    input: JSON.parse(readFileSync(new URL(f, dir), 'utf8')),
  }));
