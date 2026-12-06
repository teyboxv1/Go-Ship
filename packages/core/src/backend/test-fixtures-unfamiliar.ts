/*
 * The five unfamiliar-domain apps of the December 2026 audit (§6, §8, run log
 * `audit-2026-12-scratch-run.log`), rebuilt for C0: none of them uses the six benchmark domains'
 * words. Drafts are hand-written in the AI's format, as in the audit. Tests only.
 */
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';
import { facility, grove, workflow } from './test-fixtures-workflows';

export { facility, grove, workflow };

/** Manuscript review. Audit: `unique:Review(manuscript,reviewer)` → `column "reviewer" … does not exist`. */
export const review: Sample = {
  name: 'review',
  blueprint: bp('Authors submit manuscripts; editors assign reviewers; reviewers send verdicts.', [
    'Submit a manuscript and follow its status',
    'Editors assign reviewers and decide',
  ]),
  spec: spec(
    [
      entity('Manuscript', [
        f('title', 'string'),
        f('abstract', 'text'),
        f('status', 'enum(submitted|in_review|accepted|rejected)'),
      ]),
      entity('Assignment', [f('manuscript', 'Manuscript id'), f('dueAt', 'date time')]),
      entity('Review', [
        f('manuscript', 'Manuscript id'),
        f('verdict', 'enum(accept|reject|revise)'),
        f('comments', 'text'),
        f('score', 'number', '1–5'),
      ]),
      entity('EvidenceFile', [f('review', 'Review id'), f('url', 'string')]),
    ],
    ['Author', 'Reviewer', 'Editor'],
    [
      rule('R1', 'Reviews', 'One review per reviewer per manuscript'),
      rule('R2', 'Decisions', 'A manuscript is accepted only with two accept reviews'),
      rule('R3', 'Reviews', 'Scores are 1 to 5'),
      rule('R4', 'Privacy', 'Authors see only their own manuscripts'),
      rule('R5', 'Reviews', 'A reviewer never reviews their own manuscript'),
    ],
  ),
  draft: {
    operations: [
      op(
        'submitManuscript',
        'command',
        'authenticated',
        'Manuscript',
        'Author',
        'title, abstract',
        'none',
        'create',
      ),
      op(
        'assignReviewer',
        'command',
        'authenticated',
        'Assignment, Manuscript',
        'Editor',
        'manuscript, dueAt',
        'none',
        'create',
      ),
      op(
        'submitReview',
        'command',
        'authenticated',
        'Review, Manuscript',
        'Reviewer',
        'manuscript, verdict, comments, score',
        'unique:Review(manuscript,reviewer)',
        'create',
      ),
      op(
        'decideManuscript',
        'command',
        'authenticated',
        'Manuscript',
        'Editor',
        '',
        'none',
        'transition',
      ),
      op('listMyManuscripts', 'query', 'authenticated', 'Manuscript', 'Author', '', 'none', 'read'),
      op('listAssigned', 'query', 'authenticated', 'Assignment', 'Reviewer', '', 'none', 'read'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'One review per reviewer',
        enforcement: 'constraint',
        location: 'Review(manuscript,reviewer)',
      },
      {
        rule: 'R2',
        statement: 'Two accept reviews before accepting',
        enforcement: 'service',
        location: 'decideManuscript',
      },
      { rule: 'R3', statement: 'Score 1–5', enforcement: 'constraint', location: 'Review(score)' },
      {
        rule: 'R4',
        statement: 'Authors read own manuscripts',
        enforcement: 'rls',
        location: 'Manuscript',
      },
      { rule: 'R5', statement: 'No self-review', enforcement: 'service', location: 'submitReview' },
    ],
    stateMachines: [
      'Manuscript.status: submitted>in_review by Editor via assignReviewer; in_review>accepted by Editor via decideManuscript; in_review>rejected by Editor via decideManuscript',
    ],
    queryPatterns: ['Manuscript: filter status; sort createdAt; by listMyManuscripts'],
    ownership: [
      'Manuscript: author',
      'Assignment: via Manuscript',
      'Review: reviewer',
      'EvidenceFile: via Review',
    ],
    checks: ['Review.score: 1..5'],
    derived: [],
  },
};

/** Live sessions. Audit: `unique:Presence(session,participant)` → `column "participant" … does not exist`. */
export const huddle: Sample = {
  name: 'huddle',
  blueprint: bp('Hosts open short live sessions in rooms; participants join and send signals.', [
    'Open a session in a room',
    'Join a session and send signals while present',
  ]),
  spec: spec(
    [
      entity('Room', [f('name', 'string')]),
      entity('Session', [
        f('room', 'Room id'),
        f('status', 'enum(open|closed)'),
        f('endsAt', 'date time'),
      ]),
      entity('Presence', [f('session', 'Session id'), f('joinedAt', 'date time')]),
      entity('Signal', [f('session', 'Session id'), f('kind', 'string'), f('payload', 'text')]),
    ],
    ['Host', 'Participant'],
    [
      rule('R1', 'Sessions', 'Sessions close after two hours'),
      rule('R2', 'Presence', 'A participant joins a session once'),
      rule('R3', 'Signals', 'Only present participants read signals'),
    ],
  ),
  draft: {
    operations: [
      op(
        'openSession',
        'command',
        'authenticated',
        'Session',
        'Host',
        'room, endsAt',
        'none',
        'update',
      ),
      op(
        'joinSession',
        'command',
        'authenticated',
        'Presence, Session',
        'Participant',
        'session',
        'unique:Presence(session,participant)',
        'update',
      ),
      op(
        'sendSignal',
        'command',
        'authenticated',
        'Signal',
        'Participant',
        'session, kind, payload',
        'none',
        'update',
      ),
      op(
        'listSignals',
        'query',
        'authenticated',
        'Signal',
        'Participant, Host',
        '',
        'none',
        'read',
      ),
      op('closeExpiredSessions', 'command', 'internal', 'Session', '', '', 'none', 'transition'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'Close after 2h',
        enforcement: 'job',
        location: 'closeExpiredSessions',
      },
      {
        rule: 'R2',
        statement: 'One presence per participant',
        enforcement: 'constraint',
        location: 'Presence(session,participant)',
      },
      {
        rule: 'R3',
        statement: 'Present participants read signals',
        enforcement: 'rls',
        location: 'Signal',
      },
    ],
    stateMachines: ['Session.status: open>closed by Host via closeExpiredSessions'],
    queryPatterns: ['Signal: filter session; sort createdAt; by listSignals'],
    ownership: ['Session: host', 'Presence: participant', 'Signal: participant'],
    checks: [],
    derived: [],
  },
};

export const UNFAMILIAR = [review, huddle, workflow, grove, facility];
