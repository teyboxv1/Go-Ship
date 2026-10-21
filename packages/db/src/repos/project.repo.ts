import { ProjectSchema, type Project, type ProjectStatus } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  created_at: string;
  updated_at: string;
  status: string;
  input_json: string;
  raw_idea_text: string;
  target_tool: string | null;
}

const toProject = (r: Row): Project =>
  ProjectSchema.parse({
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    status: r.status,
    input: JSON.parse(r.input_json),
    ...(r.target_tool ? { targetTool: r.target_tool } : {}),
  });

export const createProjectRepo = (db: Db) => ({
  insert(p: Project, rawIdeaText: string): void {
    db.prepare(
      `INSERT INTO projects (id, created_at, updated_at, status, input_json, raw_idea_text, target_tool)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      p.id,
      p.createdAt,
      p.updatedAt,
      p.status,
      JSON.stringify(p.input),
      rawIdeaText,
      p.targetTool ?? null,
    );
  },
  get(id: string): Project | null {
    const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
    return r ? toProject(r) : null;
  },
  getRawIdea(id: string): string | null {
    const r = db.prepare('SELECT raw_idea_text FROM projects WHERE id = ?').get(id) as
      { raw_idea_text: string } | undefined;
    return r?.raw_idea_text ?? null;
  },
  list(): Project[] {
    return (
      db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all() as unknown as Row[]
    ).map(toProject);
  },
  setStatus(id: string, status: ProjectStatus, at: string): void {
    db.prepare('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?').run(status, at, id);
  },
  setTargetTool(id: string, toolId: string, at: string): void {
    db.prepare('UPDATE projects SET target_tool = ?, updated_at = ? WHERE id = ?').run(
      toolId,
      at,
      id,
    );
  },
});
export type ProjectRepo = ReturnType<typeof createProjectRepo>;
