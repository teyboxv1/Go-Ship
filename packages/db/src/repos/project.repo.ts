import {
  ProjectSchema,
  type Language,
  type Project,
  type ProjectInput,
  type ProjectStatus,
} from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  owner_id: string | null;
  created_at: string;
  updated_at: string;
  status: string;
  input_json: string;
  raw_idea_text: string;
  target_tool: string | null;
  language: string;
  type_source: string;
}

const toProject = (r: Row): Project =>
  ProjectSchema.parse({
    id: r.id,
    ownerId: r.owner_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    status: r.status,
    input: JSON.parse(r.input_json),
    language: r.language,
    projectTypeSource: r.type_source,
    ...(r.target_tool ? { targetTool: r.target_tool } : {}),
  });

export const createProjectRepo = (db: Db) => ({
  insert(p: Project, rawIdeaText: string): void {
    db.prepare(
      `INSERT INTO projects (id, owner_id, created_at, updated_at, status, input_json, raw_idea_text, target_tool, language, type_source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      p.id,
      p.ownerId,
      p.createdAt,
      p.updatedAt,
      p.status,
      JSON.stringify(p.input),
      rawIdeaText,
      p.targetTool ?? null,
      p.language,
      p.projectTypeSource,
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
  /** All projects of an owner (null owner = every project; used by local tools). */
  list(ownerId: string | null = null): Project[] {
    const rows = (ownerId === null
      ? db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all()
      : db
          .prepare('SELECT * FROM projects WHERE owner_id = ? ORDER BY updated_at DESC')
          .all(ownerId)) as unknown as Row[];
    return rows.map(toProject);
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
  /** Profile fields (name, type, expertise…). The raw idea text is never changed here. */
  updateInput(
    id: string,
    input: ProjectInput,
    at: string,
    typeSource?: Project['projectTypeSource'],
  ): void {
    if (typeSource) {
      db.prepare(
        'UPDATE projects SET input_json = ?, type_source = ?, updated_at = ? WHERE id = ?',
      ).run(JSON.stringify(input), typeSource, at, id);
    } else {
      db.prepare('UPDATE projects SET input_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(input),
        at,
        id,
      );
    }
  },
  setLanguage(id: string, language: Language, at: string): void {
    db.prepare('UPDATE projects SET language = ?, updated_at = ? WHERE id = ?').run(
      language,
      at,
      id,
    );
  },
  touch(id: string, at: string): void {
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(at, id);
  },
});
export type ProjectRepo = ReturnType<typeof createProjectRepo>;
