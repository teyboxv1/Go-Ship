import type { EventLogEntry } from '@go-ship/schemas';
import type { Db } from '../connection';

export const createEventRepo = (db: Db) => ({
  insert(e: EventLogEntry): void {
    db.prepare(
      `INSERT INTO events (id, project_id, stage, action, input_json, output_json, ok, model, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      e.id,
      e.projectId,
      e.stage,
      e.action,
      JSON.stringify(e.input ?? null),
      JSON.stringify(e.output ?? null),
      e.ok ? 1 : 0,
      e.model,
      Math.round(e.durationMs),
      e.createdAt,
    );
  },
  list(projectId: string): EventLogEntry[] {
    return (
      db
        .prepare('SELECT * FROM events WHERE project_id = ? ORDER BY created_at, rowid')
        .all(projectId) as Record<string, unknown>[]
    ).map((r) => ({
      id: String(r.id),
      projectId: (r.project_id as string | null) ?? null,
      stage: String(r.stage),
      action: String(r.action),
      input: JSON.parse(String(r.input_json ?? 'null')),
      output: JSON.parse(String(r.output_json ?? 'null')),
      ok: r.ok === 1,
      model: (r.model as string | null) ?? null,
      durationMs: Number(r.duration_ms),
      createdAt: String(r.created_at),
    }));
  },
});
export type EventRepo = ReturnType<typeof createEventRepo>;
