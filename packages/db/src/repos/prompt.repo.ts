import { GeneratedPromptSchema, type GeneratedPrompt } from '@go-ship/schemas';
import type { Db } from '../connection';

export const createPromptRepo = (db: Db) => ({
  insert(p: GeneratedPrompt): void {
    db.prepare('INSERT INTO prompts (project_id, json, created_at) VALUES (?, ?, ?)').run(
      p.projectId,
      JSON.stringify(p),
      p.createdAt,
    );
  },
  latest(projectId: string): GeneratedPrompt | null {
    const r = db
      .prepare('SELECT json FROM prompts WHERE project_id = ? ORDER BY id DESC LIMIT 1')
      .get(projectId) as { json: string } | undefined;
    return r ? GeneratedPromptSchema.parse(JSON.parse(r.json)) : null;
  },
});
export type PromptRepo = ReturnType<typeof createPromptRepo>;
