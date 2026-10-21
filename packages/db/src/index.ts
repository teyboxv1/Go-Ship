import { openDatabase, type Db } from './connection';
import { createAnswerRepo } from './repos/answer.repo';
import { createBlueprintRepo } from './repos/blueprint.repo';
import { createEventRepo } from './repos/event.repo';
import { createProjectRepo } from './repos/project.repo';
import { createPromptRepo } from './repos/prompt.repo';

export { openDatabase, type Db };
export type { ProjectRepo } from './repos/project.repo';
export type { BlueprintRepo } from './repos/blueprint.repo';
export type { AnswerRepo } from './repos/answer.repo';
export type { PromptRepo } from './repos/prompt.repo';
export type { EventRepo } from './repos/event.repo';

export function createRepos(db: Db) {
  return {
    projects: createProjectRepo(db),
    blueprints: createBlueprintRepo(db),
    answers: createAnswerRepo(db),
    prompts: createPromptRepo(db),
    events: createEventRepo(db),
    transaction<T>(fn: () => T): T {
      db.exec('BEGIN');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
export type Repos = ReturnType<typeof createRepos>;
