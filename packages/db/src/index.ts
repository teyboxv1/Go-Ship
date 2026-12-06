import { openDatabase, openDatabaseReadOnly, type Db } from './connection';
import { createAnswerRepo } from './repos/answer.repo';
import { createBlueprintRepo } from './repos/blueprint.repo';
import { createEventRepo } from './repos/event.repo';
import { createProjectRepo } from './repos/project.repo';
import { createPromptRepo } from './repos/prompt.repo';
import { createAttachmentRepo } from './repos/attachment.repo';
import { createGrillQuestionRepo } from './repos/grill-question.repo';
import { createTechRepo } from './repos/tech.repo';
import { createFollowUpRepo } from './repos/follow-up.repo';
import { createBuildCheckRepo } from './repos/build-check.repo';
import { createBuildSpecRepo } from './repos/build-spec.repo';
import { createBackendContractRepo, type ReadStoredContract } from './repos/backend-contract.repo';
import { createBackendCheckRepo } from './repos/backend-check.repo';
import { createDesignRepo } from './repos/design.repo';
import { createPhaseMarkRepo } from './repos/phase-mark.repo';
import { createMessageRepo } from './repos/message.repo';
import { createReferenceRepo } from './repos/reference.repo';
import { createUserRepo } from './repos/user.repo';

export { openDatabase, openDatabaseReadOnly, type Db };
export type { ProjectRepo } from './repos/project.repo';
export type { BlueprintRepo } from './repos/blueprint.repo';
export type { AnswerRepo } from './repos/answer.repo';
export type { PromptRepo } from './repos/prompt.repo';
export type { EventRepo } from './repos/event.repo';
export { toPublicAttachment, type StoredAttachment } from './repos/attachment.repo';
export { StoredQuestionSchema, type StoredQuestion } from './repos/grill-question.repo';

/** What the repos need from outside the db package. */
export interface RepoOptions {
  /** Reads a stored Backend Contract row of any version as the current version (core). */
  readContract: ReadStoredContract;
}

export function createRepos(db: Db, opts: RepoOptions) {
  return {
    projects: createProjectRepo(db),
    blueprints: createBlueprintRepo(db),
    answers: createAnswerRepo(db),
    prompts: createPromptRepo(db),
    events: createEventRepo(db),
    users: createUserRepo(db),
    messages: createMessageRepo(db),
    references: createReferenceRepo(db),
    attachments: createAttachmentRepo(db),
    grillQuestions: createGrillQuestionRepo(db),
    tech: createTechRepo(db),
    followUps: createFollowUpRepo(db),
    buildChecks: createBuildCheckRepo(db),
    buildSpecs: createBuildSpecRepo(db),
    backendContracts: createBackendContractRepo(db, opts.readContract),
    backendChecks: createBackendCheckRepo(db),
    designs: createDesignRepo(db),
    phaseMarks: createPhaseMarkRepo(db),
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
